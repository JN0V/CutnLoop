// The Mixer page's sound while a long song is still loading: Stop
// tapped before it loads, Play tapped again after, and Clear All.
// Same harness as MixerPageDoubleTap.test.ts.
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

function addSong() {
  const file = Object.assign(new Blob(['x'], { type: 'audio/mpeg' }), { name: 'song.mp3' }) as File;
  useMixerStore.getState().addTrack(file);
  const id = useMixerStore.getState().tracks[0].id;
  useMixerStore.getState().updateTrack(id, { duration: 240 });
}

const tap = async (el: El | undefined) => {
  expect(el).toBeDefined();
  void (el!.props.onClick as () => unknown)();
  await flush();
};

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

describe('Mixer page: Play while a song is loading', () => {
  it('stays silent when Stop is tapped before the song has loaded', async () => {
    addSong();
    await tap(button(render(), 'common.play'));
    await tap(stopButton(render()));

    await finishLoading();
    const tree = render();

    expect(copiesPlaying()).toBe(0);
    expect(button(tree, 'common.play')).toBeDefined();
    audio.now += 2;
    runFrames();
    expect(clock(render())).toBe('0:00');
  });

  it('plays one copy when Play is tapped again after such a Stop', async () => {
    addSong();
    await tap(button(render(), 'common.play'));
    await tap(stopButton(render()));
    await finishLoading();

    await tap(button(render(), 'common.play'));
    await finishLoading();
    const tree = render();

    expect(copiesPlaying()).toBe(1);
    expect(button(tree, 'common.pause')).toBeDefined();
  });

  it('plays one copy after two quick taps, and Clear All silences it', async () => {
    addSong();
    await tap(button(render(), 'common.play'));
    audio.now += 0.15;
    await tap(button(render(), 'common.play'));
    await finishLoading();
    expect(copiesPlaying()).toBe(1);

    await tap(button(render(), 'looper.clearAll'));
    render();

    expect(copiesPlaying()).toBe(0);
    expect(useMixerStore.getState().isPlaying).toBe(false);
  });
});
