import { useCallback, useEffect, useState } from 'react';

import { pause, play, type PlayClock, progressAt, seek, STOPPED } from './play-clock';
import { REPLAY_MS } from './timeline';

/** The replay's play, pause and jump. It stops by itself at the end. */
export function usePlayClock() {
  const [clock, setClock] = useState<PlayClock>(STOPPED);

  useEffect(() => {
    if (!clock.playing) return;
    const left = (1 - clock.at) * REPLAY_MS - (performance.now() - clock.since);
    const timer = setTimeout(
      () => setClock({ playing: false, at: 1, since: performance.now() }),
      Math.max(0, left),
    );
    return () => clearTimeout(timer);
  }, [clock]);

  return {
    clock,
    play: useCallback(() => setClock((c) => play(c, performance.now())), []),
    pause: useCallback(() => setClock((c) => pause(c, performance.now())), []),
    seek: useCallback((at: number) => setClock((c) => seek(c, at, performance.now())), []),
  };
}

/** The progress, 0 to 1, read again every `everyMs` while playing. */
export function useProgress(clock: PlayClock, everyMs: number): number {
  const [now, setNow] = useState(clock.since);

  useEffect(() => {
    if (!clock.playing) return;
    const timer = setInterval(() => setNow(performance.now()), everyMs);
    return () => clearInterval(timer);
  }, [clock, everyMs]);

  // Just after a change, `now` is still the last tick from before it.
  return progressAt(clock, Math.max(now, clock.since));
}
