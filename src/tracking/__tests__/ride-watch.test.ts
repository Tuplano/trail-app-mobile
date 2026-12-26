import { nextRideWatch, NO_RIDE, RIDE_OVER_MS, type RideWatch, SAME_RIDE_MS } from '../ride-watch';

const MINUTE = 60_000;
const shown = (lastRideAt: number): RideWatch => ({ showing: true, lastRideAt, dismissed: false });

describe('nextRideWatch', () => {
  it('does nothing on foot', () => {
    expect(nextRideWatch(NO_RIDE, false, MINUTE)).toEqual({ watch: NO_RIDE, notify: false });
  });

  it('warns once while the same ride goes on', () => {
    let { watch, notify } = nextRideWatch(NO_RIDE, true, 0);
    expect({ watch, notify }).toEqual({ watch: shown(0), notify: true });
    for (let at = MINUTE; at < 60 * MINUTE; at += MINUTE) {
      ({ watch, notify } = nextRideWatch(watch, true, at));
      expect({ watch, notify }).toEqual({ watch: shown(at), notify: false });
    }
  });

  it('keeps the card through a stop, and hides it after a while on foot', () => {
    expect(nextRideWatch(shown(0), false, RIDE_OVER_MS - 1).watch).toEqual(shown(0));
    expect(nextRideWatch(shown(0), false, RIDE_OVER_MS).watch).toEqual({
      ...shown(0),
      showing: false,
    });
  });

  it("shows the card again without a notification when the ride goes on after a long stop", () => {
    const hidden = { ...shown(0), showing: false };
    expect(nextRideWatch(hidden, true, SAME_RIDE_MS - 1)).toEqual({
      watch: shown(SAME_RIDE_MS - 1),
      notify: false,
    });
    expect(nextRideWatch(hidden, true, SAME_RIDE_MS).notify).toBe(true); // a later ride
  });

  it('stays quiet after "Keep recording"', () => {
    const dismissed = { showing: false, lastRideAt: 0, dismissed: true };
    expect(nextRideWatch(dismissed, true, 60 * MINUTE)).toEqual({
      watch: dismissed,
      notify: false,
    });
  });
});
