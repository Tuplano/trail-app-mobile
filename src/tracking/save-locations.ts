import type { LocationObject } from 'expo-location';

import { getRecordingHike } from '@/db/hikes';
import {
  addTrackPoints,
  getLastTrackPoint,
  type NewTrackPoint,
  type PathPoint,
} from '@/db/track-points';
import type { Db } from '@/db/types';

import { type HikeStats, refreshHikeStats } from './hike-stats';
import { type PressureReading, pressureAt } from './pressure';

/**
 * A fix from expo-location in the shape track_points stores, with the air
 * pressure the barometer read closest to it (null if none was close enough).
 */
export function toTrackPoint(
  location: LocationObject,
  readings: readonly PressureReading[] = [],
): NewTrackPoint {
  const { latitude, longitude, altitude, accuracy, speed } = location.coords;
  return {
    recordedAt: location.timestamp,
    lat: latitude,
    lng: longitude,
    altitudeM: altitude,
    accuracyM: accuracy,
    // Some devices report -1 when they don't know the speed.
    speedMps: speed != null && speed >= 0 ? speed : null,
    pressureHpa: pressureAt(readings, location.timestamp),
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
 * (the OS can hand a fix over twice). Every other fix is saved as it came: deciding which
 * ones count (inaccurate, a jump, standing still) is the shared rules' job
 * (src/tracking/geo), which the server runs on these same points.
 *
 * `readings` are the barometer's recent readings; each fix gets the closest one.
 */
export async function saveLocations(
  db: Db,
  locations: readonly LocationObject[],
  readings: readonly PressureReading[] = [],
): Promise<SaveResult> {
  const nothing: SaveResult = { saved: 0, userId: null, stats: null, path: null };
  if (locations.length === 0) return nothing;
  const hike = await getRecordingHike(db);
  if (!hike) return nothing;

  const last = await getLastTrackPoint(db, hike.id);
  const after = last?.recordedAt ?? -Infinity;
  const points = locations
    .filter((l) => l.timestamp >= hike.startedAt && l.timestamp > after)
    .sort((a, b) => a.timestamp - b.timestamp)
    .map((location) => toTrackPoint(location, readings));
  if (points.length === 0) return nothing;

  await addTrackPoints(db, hike.id, points);
  return { saved: points.length, userId: hike.userId, ...(await refreshHikeStats(db, hike.id)) };
}

export type SaveResult = {
  /** Points saved from this batch. */
  saved: number;
  /** Whose hike they were saved to; null when nothing was saved, or it has no owner. */
  userId: string | null;
  /** The hike's updated stats, or null when nothing was saved. */
  stats: HikeStats | null;
  /** The hike's whole path so far, or null when nothing was saved. */
  path: PathPoint[] | null;
};
