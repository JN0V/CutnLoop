import { beforeEach, describe, expect, it, vi } from 'vitest';

// The Mixer page's Play and Pause, driven as its user does. The project
// has no DOM, so the page is called as a function: React's hooks keep
// their values from one call of the page to the next (a slot per hook,
// in call order, as React keeps them), effects run after a render when
// their deps change (their cleanup first), the store's hooks read the
// real stores, and Tone is a fake whose audio clock moves on while a
// song loads (1.5 s a load), as a real one does.
//
// The fake records, for every player, when each start is heard on the
// audio clock and from which second of the song, whichever way the page
// starts it:
// - Player.start(time, offset) straight on the clock: a time already
//   past sounds at once, as Web Audio starts it, so it is heard from the
//   later of the time asked and the clock when start was called; a
//   player not loaded throws, as Tone does;
// - player.sync().start(t, offset) on the Transport: heard when the
//   Transport runs, at its start time plus t less its position then
//   (or at once, further into the song, when t is already behind);
//   Transport pause keeps the position, start goes on from it;
// - Transport.schedule(cb, t): cb gets the clock time of t;
// - Players and ToneAudioBuffers load songs into such players.
const fake = vi.hoisted(() => ({
  clock: 100,
  loadSeconds: 1.5,
  players: [] as Array<{
    url: string | null;
    disposed: boolean;
    starts: Array<{ calledAt: number; when: number; offset: number }>;
  }>,
  pending: [] as Promise<unknown>[],
  hooks: { slots: [] as unknown[], index: 0, effects: [] as Array<() => void> },
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const slot = <T,>(make: () => T): T => {
    const i = fake.hooks.index++;
    if (!(i in fake.hooks.slots)) fake.hooks.slots[i] = make();
    return fake.hooks.slots[i] as T;
  };
  const effect = (fn: () => unknown, deps?: unknown[]) => {
    const i = fake.hooks.index++;
    const prev = fake.hooks.slots[i] as { deps?: unknown[]; cleanup?: unknown } | undefined;
    const changed =
      !prev ||
      !deps ||
      !prev.deps ||
      deps.length !== prev.deps.length ||
      deps.some((d, k) => !Object.is(d, prev.deps![k]));
    if (!changed) return;
    const s: { deps?: unknown[]; cleanup?: unknown } = { deps, cleanup: undefined };
    fake.hooks.slots[i] = s;
    fake.hooks.effects.push(() => {
      if (prev && typeof prev.cleanup === 'function') (prev.cleanup as () => void)();
      s.cleanup = fn();
    });
  };
  const hooks = {
    useState: (init: unknown) =>
      slot(() => {
        const state: unknown[] = [typeof init === 'function' ? (init as () => unknown)() : init];
        state[1] = (v: unknown) => {
          state[0] = typeof v === 'function' ? (v as (p: unknown) => unknown)(state[0]) : v;
        };
        return state;
      }),
    useRef: (current: unknown) => slot(() => ({ current })),
    useCallback: (fn: unknown) => fn,
    useMemo: (fn: () => unknown) => fn(),
    useEffect: effect,
    useLayoutEffect: effect,
  };
  return { ...actual, ...hooks, default: { ...actual, ...hooks } };
});

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('wavesurfer.js', () => ({
  default: { create: () => ({ load() {}, on() {}, destroy() {}, setOptions() {}, getDuration: () => 240 }) },
}));

vi.mock('../../../services/audioExporter', () => ({
  exportAudioBuffer: vi.fn(async () => {}),
}));

vi.mock('../../../stores/mixerStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../stores/mixerStore')>();
  const get = actual.useMixerStore.getState;
  const hook = Object.assign(
    (sel?: (s: ReturnType<typeof get>) => unknown) => (sel ? sel(get()) : get()),
    actual.useMixerStore,
  );
  return { ...actual, useMixerStore: hook };
});

vi.mock('../../../stores/appStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../stores/appStore')>();
  const get = actual.useAppStore.getState;
  const hook = Object.assign(
    (sel?: (s: ReturnType<typeof get>) => unknown) => (sel ? sel(get()) : get()),
    actual.useAppStore,
  );
  return { ...actual, useAppStore: hook };
});

vi.mock('tone', () => {
  class Param {
    value = 1;
    setValueAtTime() { return this; }
    linearRampToValueAtTime() { return this; }
    exponentialRampToValueAtTime() { return this; }
    setTargetAtTime() { return this; }
    cancelScheduledValues() { return this; }
    cancelAndHoldAtTime() { return this; }
    rampTo() { return this; }
  }
  class ToneNode {
    connect() { return this; }
    disconnect() { return this; }
    toDestination() { return this; }
    chain() { return this; }
    fan() { return this; }
    dispose() { return this; }
  }
  // A time as Tone reads it: none is now, "+x" is x from now.
  const timeOf = (t: unknown): number => {
    if (t === undefined || t === null) return fake.clock;
    if (typeof t === 'string' && t.startsWith('+')) return fake.clock + Number(t.slice(1));
    const n = Number(t);
    return Number.isFinite(n) ? n : fake.clock;
  };
  // Loading a song: the clock moves on by the time it takes.
  const loadSong = () =>
    new Promise<void>((resolve) =>
      setTimeout(() => {
        fake.clock += fake.loadSeconds;
        resolve();
      }, 0),
    );
  const transport = {
    state: 'stopped' as string,
    startedAt: 0,
    posAtStart: 0,
    pos: 0,
    loop: false,
    loopStart: 0,
    loopEnd: 0,
    bpm: new Param(),
    events: [] as Array<{ cb: (time: number) => void; at: number }>,
    get seconds(): number {
      return this.state === 'started' ? this.posAtStart + fake.clock - this.startedAt : this.pos;
    },
    set seconds(v: number) {
      if (this.state === 'started') {
        this.posAtStart = Number(v);
        this.startedAt = fake.clock;
      } else {
        this.pos = Number(v);
      }
    },
    get position(): number {
      return this.seconds;
    },
    set position(v: unknown) {
      const n = Number(v);
      this.seconds = Number.isFinite(n) ? n : 0;
    },
    start(time?: unknown, offset?: unknown) {
      this.startedAt = Math.max(timeOf(time), fake.clock);
      this.posAtStart = offset !== undefined ? Number(offset) : this.pos;
      this.state = 'started';
      fake.players.forEach((p) => (p as unknown as Player).transportStarted());
      this.events.forEach((e) => {
        if (e.at >= this.posAtStart) e.cb(this.startedAt + e.at - this.posAtStart);
      });
      return this;
    },
    pause() {
      if (this.state === 'started') this.pos = this.seconds;
      this.state = 'paused';
      return this;
    },
    stop() {
      this.pos = 0;
      this.state = 'stopped';
      return this;
    },
    toggle() {
      return this.state === 'started' ? this.pause() : this.start();
    },
    cancel() {
      this.events = [];
      fake.players.forEach((p) => ((p as unknown as Player).scheduled = []));
      return this;
    },
    clear() { return this; },
    schedule(cb: (time: number) => void, at?: unknown) {
      this.events.push({ cb, at: Number(at ?? 0) || 0 });
      return this.events.length;
    },
    scheduleOnce(cb: (time: number) => void, at?: unknown) {
      return this.schedule(cb, at);
    },
    scheduleRepeat() { return 0; },
    setLoopPoints() { return this; },
    on() { return this; },
    off() { return this; },
    emit() { return this; },
  };
  class ToneAudioBuffer {
    url: string | null = null;
    duration = 240;
    loaded = false;
    ready: Promise<void> = Promise.resolve();
    constructor(src?: unknown, onload?: unknown) {
      let cb = typeof onload === 'function' ? (onload as () => void) : undefined;
      let u: unknown = src;
      if (src && typeof src === 'object') {
        const o = src as { url?: unknown; onload?: unknown; sampleRate?: unknown };
        if ('sampleRate' in o) this.loaded = true;
        u = o.url;
        if (typeof o.onload === 'function') cb = o.onload as () => void;
      }
      if (typeof u === 'string') {
        this.ready = this.load(u).then(() => {
          cb?.();
        });
      }
    }
    load(url: string) {
      this.url = url;
      const p = loadSong().then(() => {
        this.loaded = true;
      });
      fake.pending.push(p);
      return p.then(() => this);
    }
    static async fromUrl(url: string) {
      const b = new ToneAudioBuffer();
      await b.load(url);
      return b;
    }
    get() { return undefined; }
    dispose() { return this; }
  }
  class Player extends ToneNode {
    starts: Array<{ calledAt: number; when: number; offset: number }> = [];
    scheduled: Array<{ at: number; offset: number }> = [];
    synced = false;
    disposed = false;
    volume = new Param();
    loop = false;
    playbackRate = 1;
    fadeIn = 0;
    fadeOut = 0;
    private playing = false;
    private _buffer: ToneAudioBuffer;
    constructor(opts?: unknown, onloadArg?: unknown) {
      super();
      let src: unknown = opts;
      let onload = typeof onloadArg === 'function' ? (onloadArg as () => void) : undefined;
      if (opts && typeof opts === 'object' && !(opts instanceof ToneAudioBuffer)) {
        const o = opts as { url?: unknown; onload?: unknown };
        src = o.url;
        if (typeof o.onload === 'function') onload = o.onload as () => void;
      }
      this._buffer = src instanceof ToneAudioBuffer ? src : new ToneAudioBuffer(src);
      if (this._buffer.url) this._buffer.ready.then(() => onload?.());
      fake.players.push(this);
    }
    get url() { return this._buffer.url; }
    get loaded() { return this._buffer.loaded; }
    get ready() { return this._buffer.ready; }
    get buffer() { return this._buffer; }
    set buffer(b: ToneAudioBuffer) { this._buffer = b; }
    async load(url: string) {
      await this._buffer.load(url);
      return this;
    }
    sync() {
      this.synced = true;
      return this;
    }
    unsync() {
      this.synced = false;
      this.scheduled = [];
      return this;
    }
    // A start on the Transport, heard when the Transport runs.
    private heardOnTransport(at: number, offset: number) {
      const when = transport.startedAt + Math.max(0, at - transport.posAtStart);
      const off = offset + Math.max(0, transport.posAtStart - at);
      this.starts.push({ calledAt: fake.clock, when, offset: off });
    }
    transportStarted() {
      if (this.disposed || !this.synced) return;
      this.scheduled.forEach((s) => this.heardOnTransport(s.at, s.offset));
    }
    start(time?: unknown, offset?: unknown) {
      const off = Number(offset ?? 0);
      if (this.synced) {
        const at = time === undefined ? transport.seconds : Number(time);
        this.scheduled.push({ at, offset: off });
        if (transport.state === 'started') this.heardOnTransport(at, off);
        this.playing = true;
        return this;
      }
      if (!this.loaded) throw new Error('buffer is either not set or not loaded');
      const when = Math.max(timeOf(time), fake.clock);
      this.starts.push({ calledAt: fake.clock, when, offset: off });
      this.playing = true;
      return this;
    }
    stop() {
      this.playing = false;
      return this;
    }
    restart(time?: unknown, offset?: unknown) {
      return this.start(time, offset);
    }
    seek() { return this; }
    get state() {
      return this.playing ? 'started' : 'stopped';
    }
    dispose() {
      this.disposed = true;
      return this;
    }
  }
  const entriesOf = (urls: unknown, onload: unknown) => {
    let map = urls;
    let cb = onload;
    if (urls && typeof urls === 'object' && 'urls' in urls) {
      map = (urls as { urls: unknown }).urls;
      cb = (urls as { onload?: unknown }).onload;
    }
    if (cb && typeof cb === 'object') cb = (cb as { onload?: unknown }).onload;
    return {
      entries: Object.entries((map ?? {}) as Record<string, unknown>),
      cb: typeof cb === 'function' ? (cb as () => void) : undefined,
    };
  };
  class Players extends ToneNode {
    private map = new Map<string, Player>();
    volume = new Param();
    fadeIn = 0;
    fadeOut = 0;
    constructor(urls?: unknown, onload?: unknown) {
      super();
      const { entries, cb } = entriesOf(urls, onload);
      entries.forEach(([name, src]) => this.map.set(name, new Player(src)));
      Promise.all([...this.map.values()].map((p) => p.ready)).then(() => cb?.());
    }
    player(name: unknown) { return this.map.get(String(name))!; }
    has(name: unknown) { return this.map.has(String(name)); }
    get loaded() { return [...this.map.values()].every((p) => p.loaded); }
    add(name: unknown, url: unknown, cb?: () => void) {
      const p = new Player(url);
      this.map.set(String(name), p);
      p.ready.then(() => cb?.());
      return this;
    }
    stopAll() {
      this.map.forEach((p) => p.stop());
      return this;
    }
    dispose() {
      this.map.forEach((p) => p.dispose());
      return this;
    }
  }
  class ToneAudioBuffers {
    private map = new Map<string, ToneAudioBuffer>();
    constructor(urls?: unknown, onload?: unknown) {
      const { entries, cb } = entriesOf(urls, onload);
      entries.forEach(([name, src]) => this.map.set(name, src instanceof ToneAudioBuffer ? src : new ToneAudioBuffer(src)));
      Promise.all([...this.map.values()].map((b) => b.ready)).then(() => cb?.());
    }
    get(name: unknown) { return this.map.get(String(name))!; }
    has(name: unknown) { return this.map.has(String(name)); }
    get loaded() { return [...this.map.values()].every((b) => b.loaded); }
    add(name: unknown, url: unknown, cb?: () => void) {
      const b = new ToneAudioBuffer(url);
      this.map.set(String(name), b);
      b.ready.then(() => cb?.());
      return this;
    }
    dispose() { return this; }
  }
  class Gain extends ToneNode {
    gain = new Param();
    constructor(v?: unknown) {
      super();
      this.gain.value = typeof v === 'number' ? v : 1;
    }
  }
  class Panner extends ToneNode {
    pan = new Param();
    constructor(v?: unknown) {
      super();
      this.pan.value = typeof v === 'number' ? v : 0;
    }
  }
  class Volume extends ToneNode {
    volume = new Param();
    mute = false;
  }
  class Channel extends ToneNode {
    volume = new Param();
    pan = new Param();
    mute = false;
    solo = false;
  }
  const destination = new ToneNode();
  const draw = {
    schedule(cb: () => void) {
      cb();
      return this;
    },
    cancel() { return this; },
  };
  const context = {
    get currentTime() { return fake.clock; },
    state: 'running',
    lookAhead: 0,
    resume: async () => {},
    now: () => fake.clock,
    immediate: () => fake.clock,
    transport,
    destination,
    draw,
  };
  return {
    start: async () => {},
    now: () => fake.clock,
    immediate: () => fake.clock,
    loaded: async () => {
      let n: number;
      do {
        n = fake.pending.length;
        await Promise.all(fake.pending);
      } while (n !== fake.pending.length);
    },
    getContext: () => context,
    context,
    getDestination: () => destination,
    Destination: destination,
    getTransport: () => transport,
    Transport: transport,
    getDraw: () => draw,
    Draw: draw,
    Player,
    Players,
    Gain,
    Panner,
    Volume,
    Channel,
    ToneAudioBuffer,
    ToneAudioBuffers,
    Buffer: ToneAudioBuffer,
    Buffers: ToneAudioBuffers,
  };
});

import { Play, Pause } from 'lucide-react';
import { MixerPage } from '../MixerPage';
import { Button } from '../../../components/ui/Button';
import { useMixerStore, type MixerTrack } from '../../../stores/mixerStore';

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

let frames: Array<() => void> = [];

// The page's frame loop run once, as the browser does between frames.
function runFrames() {
  const due = frames;
  frames = [];
  due.forEach((f) => f());
}

// One render of the page, then its effects whose deps changed.
function render() {
  fake.hooks.index = 0;
  const page = MixerPage();
  fake.hooks.effects.splice(0).forEach((e) => e());
  return page;
}

async function settle() {
  for (let i = 0; i < 100; i++) await new Promise((r) => setTimeout(r, 0));
}

// The page is shown (and whatever it loads on showing loads), then its
// user taps the button showing the given icon (Play or Pause), and
// every load it started finishes.
async function tap(icon: unknown) {
  render();
  await settle();
  const page = render();
  const button = findAll(page, Button).find((b) => findAll(b.props.children, icon).length > 0);
  expect(button, 'the button is on the page').toBeDefined();
  await (button!.props.onClick as () => unknown)();
  await settle();
}

// A 4 minute song, loaded in the Mixer, starting at the given second.
function song(n: number, startOffset = 0): MixerTrack {
  return {
    id: `song-${n}`,
    name: `song ${n}`,
    file: null,
    url: `blob:song-${n}`,
    duration: 240,
    volume: 1,
    pan: 0,
    muted: false,
    solo: false,
    startOffset,
    fadeIn: 0,
    fadeOut: 0,
  };
}

function loadSongs(...tracks: MixerTrack[]) {
  useMixerStore.setState({
    tracks,
    isPlaying: false,
    currentTime: 0,
    totalDuration: Math.max(...tracks.map((t) => t.startOffset + t.duration)),
  });
}

// The last start heard of the song: when (on the audio clock) and from
// which second of the song, by its latest player still in use.
function lastStart(track: MixerTrack) {
  const started = fake.players.filter((p) => p.url === track.url && !p.disposed && p.starts.length > 0);
  const player = started[started.length - 1];
  return player?.starts[player.starts.length - 1];
}

// Where the mix's second 0 falls on the audio clock, by this song: what
// is heard of it at a time t is the mix at t minus this.
function mixZero(track: MixerTrack): number {
  const s = lastStart(track);
  return s ? s.when - track.startOffset - s.offset : NaN;
}

beforeEach(() => {
  fake.clock = 100;
  fake.players.length = 0;
  fake.pending.length = 0;
  fake.hooks.slots = [];
  fake.hooks.index = 0;
  fake.hooks.effects = [];
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => {
    frames.push(f);
    return frames.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

describe('Mixer page: Play', () => {
  // Two long songs
  // Given two 4 minute songs that both start at 0
  // When I tap Play
  // Then I hear their first clicks together.
  // Clauses: two songs of 240 s (setup, each load moving the fake
  //   clock, so a song started after the next one loads lags); both
  //   start at 0 (startOffset 0); heard together (the second's start
  //   time on the clock equals the first's, checked first); their
  //   first clicks (each from second 0 of the song, offset 0).
  // Cheapest wrong change: starting each player as soon as it loads
  //   puts the second after the first and fails the equality.
  it('starts two 4 minute songs that both start at 0 at the same time, each from its beginning', async () => {
    const [a, b] = [song(1), song(2)];
    loadSongs(a, b);

    await tap(Play);

    expect(lastStart(b)?.when).toBeCloseTo(lastStart(a)!.when, 6);
    expect(lastStart(a)?.offset).toBe(0);
    expect(lastStart(b)?.offset).toBe(0);
  });

  // Three songs
  // Given three 4 minute songs that all start at 0
  // When I tap Play
  // Then I hear all three together.
  // Clauses: three songs (the third checked too, the one loaded last,
  //   most behind today); all start at 0; all three heard at the same
  //   clock time as the first (checked first), each from its
  //   beginning (offset 0).
  // Cheapest wrong change: holding back only the second song to the
  //   last load leaves the third or the first apart and fails.
  it('starts three 4 minute songs that all start at 0 at the same time, each from its beginning', async () => {
    const [a, b, c] = [song(1), song(2), song(3)];
    loadSongs(a, b, c);

    await tap(Play);

    const first = lastStart(a)!.when;
    expect([lastStart(b)?.when, lastStart(c)?.when].map((w) => Math.round((w! - first) * 1e6) / 1e6)).toEqual([0, 0]);
    expect([a, b, c].map((t) => lastStart(t)?.offset)).toEqual([0, 0, 0]);
  });

  // A later start
  // Given a second song set to start at 2 s
  // When I tap Play
  // Then it comes in 2 s after the first, as in the file.
  // Clauses: the first song at 0, the second at 2 s (startOffset 2);
  //   the second comes in 2 s after the first on the clock (the gap
  //   of their start times is 2, checked first: today it is more,
  //   the second's load time pushing it past the time asked); each
  //   comes in from its own beginning (offset 0), as the exported
  //   file places a song at its start.
  // Cheapest wrong change: starting the second at the first's time
  //   gives a gap of 0 and fails.
  it('brings in a song set to start at 2 s exactly 2 s after the first', async () => {
    const [a, b] = [song(1), song(2, 2)];
    loadSongs(a, b);

    await tap(Play);

    expect(lastStart(b)!.when - lastStart(a)!.when).toBeCloseTo(2, 6);
    expect(lastStart(a)?.offset).toBe(0);
    expect(lastStart(b)?.offset).toBe(0);
  });

  // After a pause
  // Given two songs that play
  // When I tap Pause, then Play
  // Then they go on together.
  // Clauses: two 4 minute songs at 0 playing (Play tapped, then 10 s
  //   of the clock and a frame of the page pass); Pause tapped, then
  //   Play (each from the page as it shows then); together (both
  //   songs place the mix's second 0 at the same clock time after
  //   the new Play, checked first, so neither echoes the other); go
  //   on (each from the second heard when paused, not from the
  //   start: the offset is where the first song was when Pause was
  //   tapped, to half a second).
  // Cheapest wrong change: restarting both from 0 together passes
  //   the first check and fails the second.
  it('goes on with both songs together from where they were after Pause then Play', async () => {
    const [a, b] = [song(1), song(2)];
    loadSongs(a, b);
    await tap(Play);
    fake.clock += 10;
    runFrames();
    const heardWhenPaused = fake.clock - mixZero(a);

    await tap(Pause);
    fake.players.forEach((p) => (p.starts.length = 0));
    await tap(Play);

    expect(mixZero(b)).toBeCloseTo(mixZero(a), 6);
    expect(lastStart(a)?.offset).toBeCloseTo(heardWhenPaused, 0);
    expect(lastStart(b)?.offset).toBeCloseTo(heardWhenPaused, 0);
  });
});
