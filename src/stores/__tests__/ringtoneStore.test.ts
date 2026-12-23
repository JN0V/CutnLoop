import { beforeEach, describe, expect, it } from 'vitest';
import { useRingtoneStore } from '../ringtoneStore';

// The selection a ringtone starts with, and what "New file" puts back.
describe('ringtone selection', () => {
  beforeEach(() => {
    useRingtoneStore.getState().reset();
  });

  it('selects the first 30 seconds of a long file', () => {
    useRingtoneStore.getState().setDuration(215);

    const { duration, region } = useRingtoneStore.getState();
    expect(duration).toBe(215);
    expect(region.start).toBe(0);
    expect(region.end).toBe(30);
  });

  it('selects the whole file when it is shorter than 30 seconds', () => {
    useRingtoneStore.getState().setDuration(12.5);

    expect(useRingtoneStore.getState().region.end).toBe(12.5);
  });

  it('moves one edge of the selection and keeps the other', () => {
    useRingtoneStore.getState().setDuration(215);
    useRingtoneStore.getState().setRegion({ start: 12.5 });

    const { region } = useRingtoneStore.getState();
    expect(region.start).toBe(12.5);
    expect(region.end).toBe(30);
  });

  it('forgets the file, the selection and the fades on reset', () => {
    const store = useRingtoneStore.getState();
    store.setDuration(215);
    store.setRegion({ start: 10, end: 20 });
    store.setFadeIn(1.5);
    store.setFadeOut(2);

    useRingtoneStore.getState().reset();

    const after = useRingtoneStore.getState();
    expect(after.duration).toBe(0);
    expect(after.region).toMatchObject({ start: 0, end: 30 });
    expect(after.fadeIn).toBe(0);
    expect(after.fadeOut).toBe(0);
  });
});
