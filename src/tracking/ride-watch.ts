/** What the app knows about a ride during the hike being recorded. */
export type RideWatch = {
  /** Whether the "Looks like you're in a vehicle" card shows. */
  showing: boolean;
  /** When a ride was last noticed (GPS time, epoch ms); null if none yet. */
  lastRideAt: number | null;
  /** "Keep recording" was tapped: no more warnings for this hike. */
  dismissed: boolean;
};

export const NO_RIDE: RideWatch = { showing: false, lastRideAt: null, dismissed: false };

/** The card goes away after this long without a ride: longer than most stops in traffic. */
export const RIDE_OVER_MS = 3 * 60_000;
/** A ride this soon after the last one is taken for the same one, so it isn't announced again. */
export const SAME_RIDE_MS = 10 * 60_000;

/**
 * What changes once new points were checked at `at`. `notify` is true once per
 * ride. A ride that goes on after a long stop brings the card back, but
 * doesn't buzz the phone again.
 */
export function nextRideWatch(
  watch: RideWatch,
  inVehicle: boolean,
  at: number,
): { watch: RideWatch; notify: boolean } {
  if (watch.dismissed) return { watch, notify: false };
  const { lastRideAt } = watch;
  if (inVehicle) {
    const isNew = lastRideAt === null || at - lastRideAt >= SAME_RIDE_MS;
    return { watch: { ...watch, showing: true, lastRideAt: at }, notify: isNew };
  }
  const over = lastRideAt !== null && at - lastRideAt >= RIDE_OVER_MS;
  return { watch: watch.showing && over ? { ...watch, showing: false } : watch, notify: false };
}
