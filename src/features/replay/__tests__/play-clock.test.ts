import { pause, play, progressAt, seek, STOPPED } from '../play-clock';
import { REPLAY_MS } from '../timeline';

describe('the play clock', () => {
  it('counts from 0 to 1 in the length of a replay, then stays there', () => {
    const clock = play(STOPPED, 500);
    expect(progressAt(clock, 500)).toBe(0);
    expect(progressAt(clock, 500 + REPLAY_MS / 2)).toBe(0.5);
    expect(progressAt(clock, 500 + REPLAY_MS * 3)).toBe(1);
    // A clock read a moment before it was set doesn't go back.
    expect(progressAt(clock, 400)).toBe(0);
  });

  it('pauses where it is and goes on from there', () => {
    const paused = pause(play(STOPPED, 0), REPLAY_MS / 4);
    expect(progressAt(paused, 1e9)).toBe(0.25);
    expect(progressAt(play(paused, 1e9), 1e9 + REPLAY_MS / 4)).toBe(0.5);
  });

  it('plays again from the start once it has ended', () => {
    expect(play({ playing: false, at: 1, since: 0 }, 10)).toEqual({
      playing: true,
      at: 0,
      since: 10,
    });
  });

  it('jumps anywhere, still playing or still paused', () => {
    expect(seek(play(STOPPED, 0), 0.7, 50)).toEqual({ playing: true, at: 0.7, since: 50 });
    expect(seek(STOPPED, 0.7, 50).playing).toBe(false);
    expect(seek(STOPPED, -2, 0).at).toBe(0);
    // Dragged to the very end: that is the end, not a play that goes on.
    expect(seek(play(STOPPED, 0), 5, 50)).toEqual({ playing: false, at: 1, since: 50 });
  });
});
