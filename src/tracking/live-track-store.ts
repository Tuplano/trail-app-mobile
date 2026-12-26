import { create } from 'zustand';

import type { PathPoint } from '@/db/track-points';

import { EMPTY_STATS, type HikeStats } from './hike-stats';
import { NO_RIDE, type RideWatch } from './ride-watch';

type LiveTrackState = {
  /** The recording hike's stats, as of the last saved GPS point. */
  stats: HikeStats;
  /** The recording hike's smoothed and measured track, in order, for the live map. */
  path: PathPoint[];
  /** How accurate the latest GPS fix was, in meters; null until one arrives. */
  accuracyM: number | null;
  /** Whether the hiker seems to be in a vehicle, for the card on Record. */
  ride: RideWatch;
  update: (stats: HikeStats, path: PathPoint[]) => void;
  setAccuracy: (accuracyM: number | null) => void;
  setRide: (ride: RideWatch) => void;
  /** "Keep recording": hides the card and stops the warnings for this hike. */
  dismissRide: () => void;
  reset: () => void;
};

/**
 * What the Record screen shows about the track while recording. The database
 * is the real record (points and stats are saved on the hike); this store just
 * lets the location task hand fresh data to the screen.
 */
export const useLiveTrackStore = create<LiveTrackState>()((set) => ({
  stats: EMPTY_STATS,
  path: [],
  accuracyM: null,
  ride: NO_RIDE,
  update: (stats, path) => set({ stats, path }),
  setAccuracy: (accuracyM) => set({ accuracyM }),
  setRide: (ride) => set({ ride }),
  dismissRide: () => set(({ ride }) => ({ ride: { ...ride, showing: false, dismissed: true } })),
  reset: () => set({ stats: EMPTY_STATS, path: [], accuracyM: null, ride: NO_RIDE }),
}));
