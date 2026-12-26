import { create } from 'zustand';

import { getDb } from '@/db/database';
import {
  createHike,
  deleteHike,
  type HikeStatus,
  pauseHikesOfOthers,
  setHikeStatus,
} from '@/db/hikes';
import type { PathPoint } from '@/db/track-points';
import { requireSignedInUserId, signedInUserId } from '@/features/auth/auth-store';
import { queueFinishedHikes } from '@/sync/queue-hikes';
import { removeHike } from '@/sync/remove-hike';
import { requestSync } from '@/sync/sync';

import { finishHike } from './finish-hike';
import { computeTrack, type HikeStats } from './hike-stats';
import { useLiveTrackStore } from './live-track-store';
import { requireLocationAccess } from './location-permission';
import {
  ensureLocationUpdates,
  startLocationUpdates,
  stopLocationUpdates,
} from './location-task';
import { findHikeToRestore } from './restore-recording';
import { NO_RIDE } from './ride-watch';
import { saveFinishedHike } from './save-hike';
import { rideOffer } from './vehicle';

/** idle → recording ⇄ paused → finished (→ idle once the hike is saved or discarded). */
export type RecorderStatus = 'idle' | HikeStatus;

const TRANSITIONS: Record<RecorderStatus, readonly RecorderStatus[]> = {
  idle: ['recording'],
  recording: ['paused', 'finished'],
  paused: ['recording', 'finished'],
  finished: ['idle'],
};

export function canTransition(from: RecorderStatus, to: RecorderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** The hike as it would be without the ride at its start or end. */
export type TrimmedHike = {
  /** The points to keep (see saveFinishedHike). */
  from: number;
  to: number;
  /** How far the parts left out go, in meters; 0 when nothing is cut there. */
  startM: number;
  endM: number;
  startedAt: number;
  endedAt: number;
  stats: HikeStats;
  path: PathPoint[];
};

/** A ride found in the finished hike (see rideOffer in vehicle.ts). */
export type FinishedRide =
  | { kind: 'trim'; trimmed: TrimmedHike }
  | { kind: 'middle' }
  | { kind: 'all' };

export type RideChoice = 'leave-out' | 'keep';

type RecorderState = {
  status: RecorderStatus;
  hikeId: string | null;
  /** When the hike started and finished (epoch ms), for the elapsed-time clock. */
  startedAt: number | null;
  endedAt: number | null;
  /** True while a change is being saved. Screens disable their buttons meanwhile. */
  saving: boolean;
  /** True when this hike was picked back up after the app restarted. */
  restored: boolean;
  /** After Finish: the ride in the hike, if it seems to have one. */
  ride: FinishedRide | null;
  /** What the hiker chose for it; null until they do. Only applied by Save. */
  rideChoice: RideChoice | null;
  /**
   * Picks up a hike the app was recording when it was closed or crashed.
   * Called when the signed-in app opens; does nothing if a hike is already shown.
   * Pauses a hike someone else was still recording on this phone first.
   */
  restore: () => Promise<void>;
  start: () => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  /**
   * Stops recording. The hike stays on the phone, but isn't queued for upload
   * yet: the hiker names it first, then saves or discards it.
   */
  finish: () => Promise<void>;
  /** Leaves the ride out or puts it back, on screen only. Nothing is deleted before Save. */
  chooseRide: (choice: RideChoice) => void;
  /**
   * Keeps the finished hike under this name (blank: no name) and queues its
   * upload. Leaves out the ride only if that was chosen; 'ride-kept' says it
   * was, but the hike may already be uploading, so all of it was saved.
   */
  save: (title: string) => Promise<'saved' | 'ride-kept'>;
  /** Deletes the finished hike, here and (it may have uploaded already) on the server. */
  discard: () => Promise<void>;
  /**
   * The session ended: forgets the hike on screen, so the next account can't
   * see or change it. The hike itself, and GPS if it's recording, carry on
   * untouched: the login can end by itself while the phone is in a pocket.
   */
  reset: () => void;
};

const NO_HIKE = {
  status: 'idle',
  hikeId: null,
  startedAt: null,
  endedAt: null,
  saving: false,
  restored: false,
  ride: null,
  rideChoice: null,
} as const satisfies Partial<RecorderState>;

/**
 * Stopping GPS after the hike is already saved as paused/finished. If it fails,
 * nothing is lost: the location task only saves points to a recording hike.
 */
async function stopGpsQuietly(): Promise<void> {
  try {
    await stopLocationUpdates();
  } catch (error) {
    console.warn('Could not stop location updates', error);
  }
}

/** Looks for a ride in a finished hike's stored points. It's extra, so it never stops Finish. */
function findRide(points: readonly PathPoint[]): FinishedRide | null {
  try {
    const offer = rideOffer(points);
    if (offer?.kind !== 'trim') return offer;
    const kept = points.slice(offer.from, offer.to + 1);
    const { kind, ...cut } = offer;
    return {
      kind,
      trimmed: {
        ...cut,
        startedAt: kept[0].recordedAt,
        endedAt: kept[kept.length - 1].recordedAt,
        ...computeTrack(kept),
      },
    };
  } catch (error) {
    console.warn('Could not look for a ride in the hike', error);
    return null;
  }
}

/** The ride is no longer going on for the Record screen; "Keep recording" is remembered. */
function hideRideCard(): void {
  const { ride, setRide } = useLiveTrackStore.getState();
  if (ride.showing) setRide({ ...ride, showing: false });
}

/**
 * The hike recorder. Every change is saved to SQLite first and only then shown,
 * so the screen never claims a state the database doesn't have. If saving
 * fails, the recorder stays where it was and the action rejects.
 *
 * GPS runs only while recording. The location task saves fixes to whichever
 * hike the database says is recording, so the database decides, not this store.
 *
 * An action can outlast the session it was started in. It then still finishes
 * its work on that person's hike, so the database and GPS agree, but no longer
 * touches this store or the live track: those are the next account's.
 */
export const useRecorderStore = create<RecorderState>()((set, get) => {
  /** Goes up with every reset(), so an action can tell its session has ended. */
  let session = 0;
  let lastTurn: Promise<unknown> = Promise.resolve();

  /**
   * Runs `work` on the database and GPS, then shows what it returns, unless
   * the session ended meanwhile (`isCurrent()` is false from then on). `saving`
   * allows one change at a time, but reset() lifts it, so work also waits for
   * what an earlier session left running. Otherwise a slow Start by A could
   * turn GPS on after restore() turned it off for B.
   */
  async function change(
    work: (isCurrent: () => boolean) => Promise<Partial<RecorderState>>,
  ): Promise<void> {
    const mine = session;
    const isCurrent = () => mine === session;
    set({ saving: true });
    const turn = lastTurn.then(() => work(isCurrent));
    // A failure is for whoever asked; the next change still gets its turn.
    lastTurn = turn.catch(() => {});
    try {
      const patch = await turn;
      if (isCurrent()) set({ ...patch, saving: false });
    } catch (error) {
      if (isCurrent()) set({ saving: false });
      throw error;
    }
  }

  async function moveTo(
    to: RecorderStatus,
    work: (isCurrent: () => boolean) => Promise<Partial<RecorderState>>,
  ): Promise<void> {
    const { status, saving } = get();
    // A second tap while the first is still saving (e.g. Start twice) would
    // otherwise create two hikes.
    if (saving) throw new Error('The recorder is still saving the last change');
    if (!canTransition(status, to)) throw new Error(`Recorder cannot go from ${status} to ${to}`);

    await change(async (isCurrent) => ({
      ...(await work(isCurrent)),
      status: to,
      restored: false,
    }));
  }

  /** moveTo for the hike on screen, noted now: a reset() may clear it before `work` runs. */
  function moveHikeTo(
    to: RecorderStatus,
    work: (hikeId: string, isCurrent: () => boolean) => Promise<Partial<RecorderState>>,
  ): Promise<void> {
    const { hikeId } = get();
    return moveTo(to, async (isCurrent) => {
      if (!hikeId) throw new Error('No hike is being recorded');
      return work(hikeId, isCurrent);
    });
  }

  return {
    ...NO_HIKE,

    restore: async () => {
      const { status, saving } = get();
      if (status !== 'idle' || saving) return; // a hike is already on screen
      const userId = signedInUserId();
      if (!userId) return;
      await change(async (isCurrent) => {
        const db = await getDb();
        // First of all, so nothing of this account's can end up in it.
        await pauseHikesOfOthers(db, userId);
        const hike = await findHikeToRestore(db, userId);
        if (!hike) {
          await stopGpsQuietly(); // GPS left running with no hike to save to
          if (isCurrent()) useLiveTrackStore.getState().reset();
          return {};
        }

        let resumed: HikeStatus = hike.status;
        if (hike.status === 'recording') {
          try {
            await requireLocationAccess();
            await ensureLocationUpdates();
          } catch (error) {
            // GPS can't run (e.g. location was turned off while the app was
            // closed). Say so honestly: pause the hike, and the screen shows
            // how to fix access and Resume.
            console.warn('Could not restart GPS for the restored hike', error);
            await setHikeStatus(db, hike.id, 'paused');
            resumed = 'paused';
          }
        } else {
          await stopGpsQuietly();
        }

        if (isCurrent()) useLiveTrackStore.getState().update(hike.stats, hike.path);
        return {
          status: resumed,
          hikeId: hike.id,
          startedAt: hike.startedAt,
          endedAt: null,
          restored: true,
        };
      });
    },

    start: async () => {
      const userId = requireSignedInUserId(); // whoever tapped Start, even if they're gone later
      await moveTo('recording', async (isCurrent) => {
        // Check first, so missing access leaves nothing behind. The Record
        // screen walks the user through granting it before Start is shown.
        await requireLocationAccess();
        const db = await getDb();
        // restore() did this already, unless it failed. Two hikes recording
        // at once would mix two people's points, so don't start without it.
        await pauseHikesOfOthers(db, userId);
        const hike = await createHike(db, userId);
        try {
          await startLocationUpdates();
        } catch (error) {
          await deleteHike(db, hike.id); // a hike with no GPS is no use
          throw error;
        }
        if (isCurrent()) useLiveTrackStore.getState().reset();
        return { hikeId: hike.id, startedAt: hike.startedAt, endedAt: null };
      });
    },

    pause: () =>
      moveHikeTo('paused', async (hikeId, isCurrent) => {
        await setHikeStatus(await getDb(), hikeId, 'paused');
        if (isCurrent()) hideRideCard();
        await stopGpsQuietly();
        return {};
      }),

    resume: () =>
      moveHikeTo('recording', async (hikeId) => {
        await requireLocationAccess(); // it may have been turned off while paused
        await startLocationUpdates();
        try {
          await setHikeStatus(await getDb(), hikeId, 'recording');
        } catch (error) {
          await stopGpsQuietly();
          throw error;
        }
        return {};
      }),

    finish: () =>
      moveHikeTo('finished', async (hikeId, isCurrent) => {
        const { endedAt, stats, path, points } = await finishHike(await getDb(), hikeId);
        // What was saved, which can include a last batch the screen hasn't shown yet.
        if (isCurrent()) {
          useLiveTrackStore.getState().update(stats, path);
          useLiveTrackStore.getState().setRide(NO_RIDE);
        }
        await stopGpsQuietly();
        // Not queued here: the hike uploads once the hiker taps Save. If the
        // app closes before that, the hike is still saved as finished, and
        // the outbox picks it up (unnamed) when the app opens again.
        return { endedAt, ride: findRide(points), rideChoice: null };
      }),

    chooseRide: (choice) => {
      const { status, saving, ride } = get();
      if (status === 'finished' && !saving && ride?.kind === 'trim') set({ rideChoice: choice });
    },

    save: async (title) => {
      const { ride, rideChoice } = get(); // as it was when Save was tapped
      const keep = ride?.kind === 'trim' && rideChoice === 'leave-out' ? ride.trimmed : null;
      let result: 'saved' | 'ride-kept' = 'saved';
      await moveHikeTo('idle', async (hikeId, isCurrent) => {
        const name = title.trim();
        result = await saveFinishedHike(await getDb(), hikeId, name === '' ? null : name, keep);
        await queueFinishedHikes(); // waits in the outbox until sync uploads it
        void requestSync(); // upload now if online; don't make Save wait for it
        if (isCurrent()) useLiveTrackStore.getState().reset();
        return NO_HIKE;
      });
      return result;
    },

    discard: async () => {
      const userId = requireSignedInUserId(); // whoever tapped Discard, even if they're gone later
      await moveHikeTo('idle', async (hikeId, isCurrent) => {
        // The outbox may have uploaded it before it was saved (Retry queues
        // every finished hike), so it goes the same way as any deleted hike.
        // Already gone is fine: then Record only has to let go of it.
        await removeHike(await getDb(), userId, hikeId);
        void requestSync();
        if (isCurrent()) useLiveTrackStore.getState().reset();
        return NO_HIKE;
      });
    },

    reset: () => {
      session++;
      set(NO_HIKE);
    },
  };
});
