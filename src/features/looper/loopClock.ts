// One clock for the Loop Station: the first loop started sets its zero,
// every loop started after follows it. Times are on the audio clock, in
// seconds.

/** `value` wrapped into [0, length); 0 for a length that is not above 0. */
const wrap = (value: number, length: number): number => {
  if (!(length > 0) || !Number.isFinite(value)) return 0;
  const wrapped = ((value % length) + length) % length;
  // A tiny negative value can round up to the length itself.
  return wrapped >= length ? 0 : wrapped;
};

/**
 * Where to start a loop of `loopSeconds`, recorded `phase` seconds after
 * the clock's zero, so that it falls in time with the loops already
 * playing: the position in the loop to pass to `source.start(0, offset)`.
 */
export const loopOffset = (
  now: number,
  zero: number,
  phase: number,
  loopSeconds: number,
): number => wrap(now - zero - phase, loopSeconds);

/**
 * Where a recording begun at `recordStart` falls in the clock's cycle:
 * 0 when no loop plays (`zero` null), else its place within a loop of
 * `loopSeconds` counted from the zero.
 */
export const phaseOf = (
  recordStart: number,
  zero: number | null,
  loopSeconds: number,
): number => (zero === null ? 0 : wrap(recordStart - zero, loopSeconds));
