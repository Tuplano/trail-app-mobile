import type { LocationObject } from 'expo-location';

import { getHike, getRecordingHike } from '@/db/hikes';
import {
  addTrackPoints,
  getLastTrackPoint,
  type NewTrackPoint,
  type PathPoint,
} from '@/db/track-points';
import type { Db } from '@/db/types';

import { type HikeStats, refreshHikeStats } from './hike-stats';
import { type PressureReading, pressureAt } from './pressure';
import { knownHeading } from './smooth-track';

/**
 * A fix from expo-location in the shape track_points stores, with the air
 * pressure the barometer read closest to it (null if none was close enough).
 */
export function toTrackPoint(
  location: LocationObject,
  readings: readonly PressureReading[] = [],
): NewTrackPoint {
  const { latitude, longitude, altitude, accuracy, speed, heading } = location.coords;
  return {
    recordedAt: location.timestamp,
    lat: latitude,
    lng: longitude,
    altitudeM: altitude,
    accuracyM: accuracy,
    // Some devices report -1 when they don't know the speed.
    speedMps: speed != null && speed >= 0 ? speed : null,
    pressureHpa: pressureAt(readings, location.timestamp),
    headingDeg: knownHeading(heading),
  };
}

/**
 * Saves a batch of fixes from the background location task to the hike being
 * recorded, oldest first. Returns how many were saved: 0 when no hike is
 * recording (paused or finished), because fixes can still arrive just after.
 *
 * Fixes from before the hike started are dropped: when GPS turns on, Android
 * can first hand over its last known position, which may be minutes old and
 * somewhere else entirely. So are fixes not newer than the last saved one
 * (the OS can hand a fix over twice). Every other fix is saved as it came:
 * taking out the wobble is smoothTrack's job, and deciding which ones count
 * (inaccurate, a jump, standing still) the shared rules' (src/tracking/geo).
 * Finishing the hike replaces the saved positions with the smoothed ones, so
 * a batch that is still being saved then is dropped: raw points must not end
 * up in a smoothed track.
 *
 * `readings` are the barometer's recent readings; each fix gets the closest one.
 */
export async function saveLocations(
  db: Db,
  locations: readonly LocationObject[],
  readings: readonly PressureReading[] = [],
): Promise<SaveResult> {
  const nothing: SaveResult = { saved: 0, hikeId: null, userId: null, stats: null, path: null };
  if (locations.length === 0) return nothing;
  const hike = await getRecordingHike(db);
  if (!hike) return nothing;

  let saved = 0;
  // Checked and saved in one step, so Finish can't come in between. Paused is
  // fine: these fixes are from before the pause.
  await db.withTransactionAsync(async (tx) => {
    const status = (await getHike(tx, hike.id))?.status;
    if (status === undefined || status === 'finished') return;

    const last = await getLastTrackPoint(tx, hike.id);
    const after = last?.recordedAt ?? -Infinity;
    const points = locations
      .filter((l) => l.timestamp >= hike.startedAt && l.timestamp > after)
      .sort((a, b) => a.timestamp - b.timestamp)
      .map((location) => toTrackPoint(location, readings));
    await addTrackPoints(tx, hike.id, points);
    saved = points.length;
  });
  if (saved === 0) return nothing;

  // Apart from saving, so the points are kept even if this fails.
  const track = await refreshHikeStats(db, hike.id);
  return {
    saved,
    hikeId: hike.id,
    userId: hike.userId,
    stats: track?.stats ?? null,
    path: track?.path ?? null,
  };
}

export type SaveResult = {
  /** Points saved from this batch. */
  saved: number;
  /** The hike they were saved to; null when nothing was saved. */
  hikeId: string | null;
  /** Whose hike they were saved to; null when nothing was saved, or it has no owner. */
  userId: string | null;
  /** The hike's updated stats, or null when nothing was saved or it was finished meanwhile. */
  stats: HikeStats | null;
  /** The hike's whole path so far, or null when `stats` is. */
  path: PathPoint[] | null;
};
