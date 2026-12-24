import { REPLAY_MS } from './timeline';

/**
 * Where the replay is. The app's side holds it; the 3D page gets each change
 * and counts on by itself, so nothing has to cross between them on every frame.
 */
export type PlayClock = {
  playing: boolean;
  /** Progress (0 to 1) when this was set. */
  at: number;
  /** When it was set, in ms on the same clock as `now` below. */
  since: number;
};

export const STOPPED: PlayClock = { playing: false, at: 0, since: 0 };

/** The progress at `now`, from 0 to 1. */
export function progressAt(clock: PlayClock, now: number): number {
  if (!clock.playing) return clock.at;
  return Math.min(1, clock.at + Math.max(0, now - clock.since) / REPLAY_MS);
}

/** Starts, or goes on; at the end it starts again from the beginning. */
export function play(clock: PlayClock, now: number): PlayClock {
  const at = progressAt(clock, now);
  return { playing: true, at: at >= 1 ? 0 : at, since: now };
}

export function pause(clock: PlayClock, now: number): PlayClock {
  return { playing: false, at: progressAt(clock, now), since: now };
}

/** Jumps to a place, and keeps playing if it was. */
export function seek(clock: PlayClock, at: number, now: number): PlayClock {
  const to = Math.max(0, Math.min(1, at));
  return { playing: clock.playing && to < 1, at: to, since: now };
}
