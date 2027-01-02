import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// These tests record a held note on a Loop Station pad through the
// page itself: the pad's Record is tapped, its 3 s countdown runs,
// the page's recorder takes the microphone's sound, and then the pad
// is played or the mix is exported. They drive the page as
// LooperPage.test.ts does: no DOM, the page called as a function.
// Here React's state setter runs its updater (the countdown counts
// down through it). The timers and the clock are fake, and so are the
// microphone, its recorder and the decoding.
//
// The fake recorder returns what the browser returned in the issue's
// measurement: 99 % of the time it ran (1.98 s of a 2 s run, 3.96 s
// of a 4 s run). All of it is the held note: a tone that swings
// +0.5, -0.5 from one sample to the next. The note never stands
// still. So a silence is any two samples in a row that do not swing
// across zero: zeros, a tail held flat, or a tail filled with one
// constant all count as silence.
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const hooks = {
    useState: (init: unknown) => {
      const box = { value: typeof init === 'function' ? (init as () => unknown)() : init };
      const set = (next: unknown) => {
        box.value = typeof next === 'function' ? (next as (prev: unknown) => unknown)(box.value) : next;
      };
      return [box.value, set];
    },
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

// Samples a second: 10 ms a sample, so the 20 ms lost is 2 samples.
const SR = 100;
// The held note's level. It swings +NOTE, -NOTE, sample after sample.
const NOTE = 0.5;
// A swing counts as heard when it reaches past half the note.
const HEARD = NOTE / 2;
// The share of the time it ran that the recorder returns.
const CAPTURED = 0.99;

// The held note, n samples of it: +0.5, -0.5, +0.5, -0.5, ...
const heldNote = (n: number) => Float32Array.from({ length: n }, (_, i) => (i % 2 === 0 ? NOTE : -NOTE));

// The real setTimeout, kept when this module loads, before
// beforeEach fakes the timers: the fake timers replace the global,
// not this reference. It lets the page's blob read (a real macrotask
// in Node) settle between two steps of the fake clock.
const realSetTimeout = globalThis.setTimeout;
const nextMacrotask = () => new Promise<void>((resolve) => realSetTimeout(resolve, 0));

function fakeBuffer(channels: Float32Array[], sampleRate = SR): AudioBuffer {
  return {
    numberOfChannels: channels.length,
    length: channels[0].length,
    sampleRate,
    duration: channels[0].length / sampleRate,
    getChannelData: (c: number) => channels[c],
    copyToChannel: (src: Float32Array, c: number, start = 0) => channels[c].set(src.subarray(0, channels[c].length - start), start),
    copyFromChannel: (dst: Float32Array, c: number, start = 0) => dst.set(channels[c].subarray(start, start + dst.length)),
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
// What the last recorder run captured: the note, as long as it ran.
let lastCapture: AudioBuffer | null = null;

class FakeAudioContext {
  private born = Date.now();
  sampleRate = SR;
  state = 'running';
  destination = {};
  sources: FakeSource[] = [];
  constructor() {
    contexts.push(this);
  }
  get currentTime() {
    return (Date.now() - this.born) / 1000;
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
  async decodeAudioData(): Promise<AudioBuffer> {
    return lastCapture!;
  }
  async resume() {}
  async close() {}
}

type Listener = (e: unknown) => void;

// A recorder of the held note. From start() to stop() it captures
// 99 % of the time it ran, in two channels, all of it the note.
class FakeMediaRecorder {
  static isTypeSupported() {
    return true;
  }
  stream: unknown;
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable: Listener | null = null;
  onstop: Listener | null = null;
  onstart: Listener | null = null;
  private startedAt = 0;
  private listeners: Record<string, Listener[]> = {};
  constructor(stream: unknown) {
    this.stream = stream;
  }
  addEventListener(type: string, fn: Listener) {
    (this.listeners[type] ??= []).push(fn);
  }
  removeEventListener(type: string, fn: Listener) {
    this.listeners[type] = (this.listeners[type] ?? []).filter((l) => l !== fn);
  }
  private emit(type: string, e: unknown) {
    const handler = (this as unknown as Record<string, Listener | null>)[`on${type}`];
    handler?.(e);
    (this.listeners[type] ?? []).forEach((l) => l(e));
  }
  start() {
    this.state = 'recording';
    this.startedAt = Date.now();
    queueMicrotask(() => this.emit('start', {}));
  }
  requestData() {}
  stop() {
    if (this.state !== 'recording') return;
    this.state = 'inactive';
    const seconds = ((Date.now() - this.startedAt) / 1000) * CAPTURED;
    const n = Math.floor(seconds * SR + 1e-9);
    lastCapture = fakeBuffer([heldNote(n), heldNote(n)]);
    queueMicrotask(() => {
      this.emit('dataavailable', { data: new Blob(['held note']) });
      this.emit('stop', {});
    });
  }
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

const padOf = (page: unknown, id: number) =>
  findAll(page, LoopPad).find((el) => (el.props.pad as { id: number }).id === id)!;

// Records pad 1 through the page with the note held all along: its
// Record tapped, then the countdown and the recording run on the fake
// clock until the page stores the loop. Returns the stored loop.
async function recordHeldNote(): Promise<AudioBuffer> {
  (padOf(LooperPage(), 0).props.onRecord as () => void)();
  for (let i = 0; i < 400 && !useLooperStore.getState().pads[0].audioBuffer; i++) {
    await vi.advanceTimersByTimeAsync(50);
    await nextMacrotask();
  }
  const buffer = useLooperStore.getState().pads[0].audioBuffer;
  expect(buffer, 'the page stored no loop for pad 1').not.toBeNull();
  return buffer!;
}

// What pad 1 sounds like over two turns when played: its Play
// tapped, its source read from the offset the page starts it at,
// looped.
function playTwoTurns(): { left: number[]; right: number[]; loop: boolean } {
  (padOf(LooperPage(), 0).props.onPlay as () => void)();
  const source = contexts[contexts.length - 1].sources.at(-1)!;
  const buffer = source.buffer!;
  const call = (source.start.mock.calls[0] ?? []) as number[];
  const offset = Math.round((call[1] ?? 0) * buffer.sampleRate);
  const l = buffer.getChannelData(0);
  const r = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : l;
  const left: number[] = [];
  const right: number[] = [];
  for (let i = 0; i < 2 * buffer.length; i++) {
    const j = (offset + i) % buffer.length;
    left.push(l[j]);
    right.push(r[j]);
  }
  return { left, right, loop: source.loop };
}

// Returns the places (the index of the first sample of each pair)
// where two samples in a row do not swing across zero: one must be
// at or above +half the note and the other at or below -half. Zeros
// fail this, and so does a tail held flat or filled with one value.
const silences = (samples: ArrayLike<number>) => {
  const s = Array.from(samples);
  const out: number[] = [];
  for (let i = 0; i + 1 < s.length; i++) {
    const pair = [s[i], s[i + 1]];
    if (!(pair.some((v) => v >= HEARD) && pair.some((v) => v <= -HEARD))) out.push(i);
  }
  return out;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  contexts.length = 0;
  lastCapture = null;
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: async () => ({ active: true, getTracks: () => [] }) },
  });
  vi.mocked(exportAudioBuffer).mockClear();
  useLooperStore.getState().clearAllPads();
  useLooperStore.setState({ masterVolume: 1, tempo: 120, bars: 1 });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Loop Station page: a held note recorded on a pad', () => {
  // Held note
  // Given a steady note held during a whole 2 s recording (120 BPM,
  //   1 bar; the recorder returns 1.98 s of it, as the browser did)
  // When I play the pad
  // Then I hear no silence where the loop starts again: over two
  //   turns, every two samples in a row swing across zero on both
  //   sides.
  // Clauses:
  //   - the note held the whole time: the fake recorder returns the
  //     swinging note for all it captured;
  //   - 2 s: tempo 120 and 1 bar set in the store;
  //   - the pad played through the page's Play, looped: source.loop
  //     is true;
  //   - no silence at the turn: the silent places over two turns,
  //     the seam included, must be none. Today the last 2 samples of
  //     each turn are 0 and fail;
  //   - both sides checked.
  // Cheapest wrong changes:
  //   - holding the last captured sample flat to the end, or filling
  //     the tail with one value, leaves a pair that does not swing
  //     and fails;
  //   - shortening the loop to what was captured is refused by the
  //     Same length test.
  it('plays a 2 s held note over two turns with no silence at the turn', async () => {
    await recordHeldNote();

    const played = playTwoTurns();

    expect(silences(played.left)).toEqual([]);
    expect(silences(played.right)).toEqual([]);
    expect(played.loop).toBe(true);
  });

  // Longer loop
  // Given the same note over a 4 s recording (120 BPM, 2 bars; the
  //   recorder returns 3.96 s of it)
  // When I play the pad
  // Then I hear no silence where the loop starts again: over two
  //   turns, every two samples in a row swing across zero.
  // Clauses:
  //   - 4 s: bars 2 set in the store, and the checked loop is 4 s
  //     long (400 samples), so a fix sized for 2 s alone fails;
  //   - no silence at the turn: today the last 4 samples are 0 and
  //     fail.
  // Cheapest wrong changes:
  //   - a fixed 20 ms patch at the end leaves 20 ms of silence here;
  //   - a tail held flat fails the swing check.
  it('plays a 4 s held note over two turns with no silence at the turn', async () => {
    useLooperStore.setState({ bars: 2 });
    const loop = await recordHeldNote();

    const played = playTwoTurns();

    expect(silences(played.left)).toEqual([]);
    expect(silences(played.right)).toEqual([]);
    expect(loop.length).toBe(4 * SR);
  });

  // In the file
  // Given a pad with that held note (recorded 2 s through the page)
  // When I export the mix from the Export dialog
  // Then the file holds the note to its last moment: every two
  //   samples in a row, the last two included, swing across zero.
  // Clauses:
  //   - the pad recorded through the page, not a buffer set by hand;
  //   - the export run through the dialog's onExport;
  //   - the file's samples read where the exporter receives them;
  //   - the note held to the last sample: the last pair must swing.
  //     Today it is 0, 0 and fails. A flat tail fails too.
  // Cheapest wrong change: filling only the played source, not the
  //   stored loop, leaves the end of the file silent.
  it('exports a mix that holds the recorded note to its last sample', async () => {
    await recordHeldNote();

    const [dialog] = findAll(LooperPage(), ExportDialog);
    await (dialog.props.onExport as (name: string, format: ExportFormat) => Promise<void>)('mix', 'wav');
    const calls = vi.mocked(exportAudioBuffer).mock.calls;
    const mix = calls[calls.length - 1][0];
    const left = mix.getChannelData(0);
    const right = mix.getChannelData(1);

    expect(silences(left)).toEqual([]);
    expect(silences(right)).toEqual([]);
    expect(Math.abs(left[left.length - 1])).toBeCloseTo(NOTE, 5);
  });

  // Same length
  // Given a tempo of 120 BPM and 1 bar
  // When I record a pad (the held note, through the page)
  // Then the loop still lasts 2 s: 200 samples at 100 a second.
  // Clauses:
  //   - 120 BPM and 1 bar: set in the store;
  //   - recorded through the page;
  //   - the stored loop lasts exactly 2 s: its duration and its
  //     length in samples are both checked, so it fails on a loop
  //     cut to the 1.98 s captured or grown past 2 s.
  // Kept as today: the base already stores a 2 s loop.
  it('keeps a loop recorded at 120 BPM over 1 bar 2 s long', async () => {
    const loop = await recordHeldNote();

    expect(loop.duration).toBeCloseTo(2, 6);
    expect(loop.length).toBe(2 * SR);
  });
});
