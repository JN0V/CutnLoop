import { beforeEach, describe, expect, it, vi } from 'vitest';

// The Mixer page's Play, Pause and Stop buttons when Play is tapped
// twice before a long song is loaded. Driven as the Loop Station page
// tests do: no DOM, the page called as a function. Its hooks keep
// their state from one render to the next (by call order), so a tap
// made on one render is seen by the next, as in a browser. The Tone
// audio library is faked: a player sounds from its start() until its
// stop() or dispose(); loads stay pending until the test resolves
// them, as a 4 minute song still loading at the second tap.

const rt = vi.hoisted(() => ({
  slots: [] as unknown[],
  cursor: 0,
  effects: [] as Array<() => void>,
}));

type FakePlayerState = { sounding: boolean };

const audio = vi.hoisted(() => ({
  now: 0,
  players: [] as FakePlayerState[],
  pending: [] as Array<() => void>,
  destination: { mute: false },
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const slot = <T,>(make: () => T): T => {
    const i = rt.cursor++;
    if (!(i in rt.slots)) rt.slots[i] = make();
    return rt.slots[i] as T;
  };
  const changed = (a?: unknown[], b?: unknown[]) =>
    !a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
  const useEffect = (fn: () => unknown, deps?: unknown[]) => {
    const s = slot(() => ({ first: true, deps: undefined as unknown[] | undefined, cleanup: undefined as (() => void) | undefined }));
    if (s.first || changed(s.deps, deps)) {
      s.first = false;
      s.deps = deps;
      rt.effects.push(() => {
        s.cleanup?.();
        const c = fn();
        s.cleanup = typeof c === 'function' ? (c as () => void) : undefined;
      });
    }
  };
  const hooks = {
    useState: (init: unknown) => {
      const s = slot(() => ({ value: typeof init === 'function' ? (init as () => unknown)() : init }));
      const set = (next: unknown) => {
        s.value = typeof next === 'function' ? (next as (v: unknown) => unknown)(s.value) : next;
      };
      return [s.value, set];
    },
    useRef: (current: unknown) => slot(() => ({ current })),
    useCallback: (fn: unknown) => fn,
    useMemo: (fn: () => unknown) => fn(),
    useEffect,
    useLayoutEffect: useEffect,
  };
  return { ...actual, ...hooks, default: { ...actual, ...hooks } };
});

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../stores/mixerStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../stores/mixerStore')>();
  const store = actual.useMixerStore;
  const hook = Object.assign(
    (sel?: (s: ReturnType<typeof store.getState>) => unknown) => (sel ? sel(store.getState()) : store.getState()),
    store,
  );
  return { ...actual, useMixerStore: hook };
});

vi.mock('../../../stores/appStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../stores/appStore')>();
  const store = actual.useAppStore;
  const hook = Object.assign(
    (sel?: (s: ReturnType<typeof store.getState>) => unknown) => (sel ? sel(store.getState()) : store.getState()),
    store,
  );
  return { ...actual, useAppStore: hook };
});

vi.mock('../../../services/audioExporter', () => ({
  exportAudioBuffer: vi.fn(async () => {}),
}));

vi.mock('wavesurfer.js', () => ({
  default: { create: () => ({ load: () => {}, on: () => {}, destroy: () => {}, setOptions: () => {}, getDuration: () => 240 }) },
}));

vi.mock('tone', () => {
  const param = () => {
    const p: Record<string, unknown> = { value: 1 };
    for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'rampTo', 'cancelScheduledValues', 'cancelAndHoldAtTime']) {
      p[m] = () => p;
    }
    return p;
  };
  class Node {
    gain = param();
    pan = param();
    volume = param();
    connect() { return this; }
    disconnect() { return this; }
    toDestination() { return this; }
    chain() { return this; }
    dispose() { return this; }
  }
  class Player extends Node {
    url: string | undefined;
    loaded = false;
    disposed = false;
    sounding = false;
    onload: (() => void) | undefined;
    buffer = { duration: 240, loaded: false };
    constructor(arg?: unknown) {
      super();
      const o = (typeof arg === 'string' ? { url: arg } : (arg ?? {})) as { url?: string; onload?: () => void };
      this.url = o.url;
      this.onload = o.onload;
      audio.players.push(this);
      if (this.url) void this.load(this.url);
    }
    load(url: string) {
      this.url = url;
      return new Promise<this>((resolve) => {
        audio.pending.push(() => {
          this.loaded = true;
          this.buffer.loaded = true;
          this.onload?.();
          resolve(this);
        });
      });
    }
    get state() { return this.sounding ? 'started' : 'stopped'; }
    start() { if (!this.disposed) this.sounding = true; return this; }
    stop() { this.sounding = false; return this; }
    dispose() { this.disposed = true; this.sounding = false; return this; }
  }
  const destination = Object.assign(audio.destination, new Node());
  return {
    start: async () => {},
    now: () => audio.now,
    loaded: () => new Promise<void>((resolve) => audio.pending.push(() => resolve())),
    getDestination: () => destination,
    Destination: destination,
    Player,
    Gain: Node,
    Panner: Node,
  };
});

import { Square } from 'lucide-react';
import { MixerPage } from '../MixerPage';
import { Button } from '../../../components/ui/Button';
import { useMixerStore } from '../../../stores/mixerStore';

type El = { type: unknown; props: Record<string, unknown> };

function findAll(node: unknown, match: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    node.forEach((n) => findAll(n, match, out));
    return out;
  }
  if (node && typeof node === 'object' && 'props' in node) {
    const el = node as El;
    if (match(el)) out.push(el);
    findAll(el.props.children, match, out);
  }
  return out;
}

const hasText = (node: unknown, text: string): boolean =>
  node === text ||
  (Array.isArray(node) && node.some((n) => hasText(n, text))) ||
  (!!node && typeof node === 'object' && 'props' in node && hasText((node as El).props.children, text));

const button = (tree: unknown, text: string) =>
  findAll(tree, (el) => el.type === Button && hasText(el.props.children, text))[0];
const stopButton = (tree: unknown) =>
  findAll(tree, (el) => el.type === Button && findAll(el.props.children, (c) => c.type === Square).length > 0)[0];
// The clock: the first m:ss the timeline shows (the second is the length).
const clock = (tree: unknown) =>
  findAll(tree, (el) => el.type === 'span' && typeof el.props.children === 'string' && /^\d+:\d{2}$/.test(el.props.children as string))[0]
    ?.props.children;

// One render of the page, then its effects, as React would run them.
function render(): unknown {
  rt.cursor = 0;
  rt.effects.length = 0;
  const tree = MixerPage();
  rt.effects.splice(0).forEach((e) => e());
  return tree;
}

const flush = async () => {
  for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0));
};

async function finishLoading() {
  for (let i = 0; i < 10 && audio.pending.length > 0; i++) {
    audio.pending.splice(0).forEach((f) => f());
    await flush();
  }
}

let frames = new Map<number, (t: number) => void>();
let nextFrame = 1;
function runFrames() {
  const due = [...frames.values()];
  frames = new Map();
  due.forEach((f) => f(audio.now * 1000));
}

const copiesPlaying = () => (audio.destination.mute ? 0 : audio.players.filter((p) => p.sounding).length);

// Given a 4 minute song in the Mixer, Play tapped twice 0.15 s apart,
// the song still loading at the second tap; then it loads. The second
// tap lands on Play if the page still shows it enabled; a page that
// hides or disables Play after the first tap gets no second tap.
async function twoQuickTaps(): Promise<unknown> {
  const file = Object.assign(new Blob(['x'], { type: 'audio/mpeg' }), { name: 'song.mp3' }) as File;
  useMixerStore.getState().addTrack(file);
  const id = useMixerStore.getState().tracks[0].id;
  useMixerStore.getState().updateTrack(id, { duration: 240 });
  expect(useMixerStore.getState().totalDuration).toBe(240);

  const first = button(render(), 'common.play');
  void (first.props.onClick as () => unknown)();
  await flush();

  audio.now += 0.15;
  const second = button(render(), 'common.play');
  if (second && !second.props.disabled) void (second.props.onClick as () => unknown)();
  await flush();

  await finishLoading();
  return render();
}

beforeEach(() => {
  rt.slots.length = 0;
  audio.now = 0;
  audio.players.length = 0;
  audio.pending.length = 0;
  audio.destination.mute = false;
  frames = new Map();
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => {
    const n = nextFrame++;
    frames.set(n, cb);
    return n;
  });
  vi.stubGlobal('cancelAnimationFrame', (n: number) => {
    frames.delete(n);
  });
  useMixerStore.getState().clearTracks();
  useMixerStore.setState({ isPlaying: false, currentTime: 0 });
});

describe('Mixer page: a double tap on Play', () => {
  // Two quick taps
  // Given a 4 minute song in the Mixer
  // When I tap Play twice within 0.2 s
  // Then at most one copy of the song plays.
  // Clauses: a 4 minute song (setup: duration 240, checked as the mix
  // length; its load still pending at the second tap); two taps 0.15 s
  // apart (setup: both on Play when shown); at most one copy plays
  // (copies sounding toBeLessThanOrEqual 1, first assertion); the sound
  // matches the button shown, per the Scope (Pause shown: one copy;
  // Play shown: none).
  // Cheapest wrong change: never playing at all passes the first
  // check, fails the second while Pause is shown; keeping two copies
  // fails the first.
  it('plays at most one copy of the song', async () => {
    const tree = await twoQuickTaps();

    expect(copiesPlaying()).toBeLessThanOrEqual(1);
    expect(copiesPlaying()).toBe(button(tree, 'common.pause') ? 1 : 0);
  });

  // Pause works
  // Given a song started by two quick taps
  // When I tap Pause
  // Then the page is silent.
  // Clauses: a song started by two quick taps (setup: twoQuickTaps,
  // then the Pause button shown); Pause tapped (its onClick); the page
  // silent (no player sounding, first assertion after the tap, and
  // still none once the page's frames have run).
  // Cheapest wrong change: stopping only the last player created
  // leaves the first tap's copy sounding and fails toBe(0).
  it('silences the page when Pause is tapped', async () => {
    const tree = await twoQuickTaps();
    const pause = button(tree, 'common.pause');
    expect(pause).toBeDefined();

    await (pause.props.onClick as () => unknown)();
    await flush();

    expect(copiesPlaying()).toBe(0);
    audio.now += 1;
    runFrames();
    await flush();
    expect(copiesPlaying()).toBe(0);
  });

  // Stop works
  // Given a song started by two quick taps
  // When I tap Stop
  // Then the page is silent and the clock reads 0:00.
  // Clauses: a song started by two quick taps, played 5 s (setup:
  // twoQuickTaps, frames run at 5 s); Stop tapped (the Square button);
  // the page silent (no player sounding, first assertion); the clock
  // reads 0:00 (the timeline's clock text, read after a further second
  // of frames, so a clock loop left running shows).
  // Cheapest wrong change: stopping only the last player fails the
  // silence; cancelling only the last clock loop makes the clock read
  // 0:06 and fails toBe('0:00').
  it('silences the page and resets the clock to 0:00 when Stop is tapped', async () => {
    await twoQuickTaps();
    audio.now += 5;
    runFrames();
    await flush();
    const stop = stopButton(render());
    expect(stop).toBeDefined();

    await (stop.props.onClick as () => unknown)();
    await flush();

    expect(copiesPlaying()).toBe(0);
    audio.now += 1;
    runFrames();
    await flush();
    expect(copiesPlaying()).toBe(0);
    expect(clock(render())).toBe('0:00');
  });
});
