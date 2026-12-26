import type { components } from '@/api/schema';

import type { Db, Tx } from './types';

/**
 * One GPS fix, in the same shape the API's POST /hikes/:id/points takes, so
 * sync can upload rows as they come out of the database.
 */
export type TrackPoint = components['schemas']['UploadPointsDto']['points'][number];

/** A fix from the location task, before it has a place (seq) in the hike. */
export type NewTrackPoint = Omit<TrackPoint, 'seq'> & {
  /**
   * Which way the hiker was going, in degrees clockwise from north. Only for
   * smoothing on the phone, so it's not part of what gets uploaded.
   */
  headingDeg?: number | null;
};

type TrackPointRow = {
  seq: number;
  recorded_at: number;
  lat: number;
  lng: number;
  altitude_m: number | null;
  accuracy_m: number | null;
  speed_mps: number | null;
  pressure_hpa: number | null;
};

/** Points per statement. SQLite caps bound values per statement; 500 × 9 stays far below it. */
const WRITE_BATCH = 500;

/**
 * Appends points to a hike, numbering them after the ones already saved
 * (0, 1, 2… with no gaps). Each batch is a single INSERT that reads the next
 * seq itself, so it is all-or-nothing and two writers can't pick the same seq.
 */
export async function addTrackPoints(
  db: Tx,
  hikeId: string,
  points: readonly NewTrackPoint[],
): Promise<void> {
  for (let start = 0; start < points.length; start += WRITE_BATCH) {
    const batch = points.slice(start, start + WRITE_BATCH);
    // VALUES columns are named column1…column9; column1 is the point's
    // position in this batch, added to the hike's next free seq.
    const values = batch.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
    const params = batch.flatMap((p, i) => [
      i,
      p.recordedAt,
      p.lat,
      p.lng,
      p.altitudeM ?? null,
      p.accuracyM ?? null,
      p.speedMps ?? null,
      p.pressureHpa ?? null,
      p.headingDeg ?? null,
    ]);

    await db.runAsync(
      `INSERT INTO track_points
         (hike_id, seq, recorded_at, lat, lng, altitude_m, accuracy_m, speed_mps, pressure_hpa,
          heading_deg)
       SELECT ?, next.seq + p.column1, p.column2, p.column3, p.column4, p.column5, p.column6,
              p.column7, p.column8, p.column9
       FROM (VALUES ${values}) AS p,
            (SELECT COALESCE(MAX(seq) + 1, 0) AS seq FROM track_points WHERE hike_id = ?) AS next
       ORDER BY p.column1`,
      [hikeId, ...params, hikeId],
    );
  }
}

/**
 * Moves points that are already saved; everything else about them stays. For
 * finishing a hike (see tracking/finish-hike.ts), inside its transaction: this
 * takes several statements, and half a smoothed track must never be kept.
 */
export async function setTrackPositions(
  tx: Tx,
  hikeId: string,
  positions: readonly Pick<TrackPoint, 'seq' | 'lat' | 'lng'>[],
): Promise<void> {
  for (let start = 0; start < positions.length; start += WRITE_BATCH) {
    const batch = positions.slice(start, start + WRITE_BATCH);
    await tx.runAsync(
      `UPDATE track_points SET lat = p.column2, lng = p.column3
       FROM (VALUES ${batch.map(() => '(?, ?, ?)').join(', ')}) AS p
       WHERE hike_id = ? AND seq = p.column1`,
      [...batch.flatMap((p) => [p.seq, p.lat, p.lng]), hikeId],
    );
  }
}

/**
 * Just what stats need from a point: where, when, how high, how sure the GPS
 * was (the shared rules ignore steps smaller than a fix's accuracy), and the
 * air pressure (the rules take the climb from it when there is one).
 */
export type PathPoint = Pick<
  TrackPoint,
  'recordedAt' | 'lat' | 'lng' | 'altitudeM' | 'accuracyM' | 'pressureHpa'
>;

type PathRow = Pick<
  TrackPointRow,
  'recorded_at' | 'lat' | 'lng' | 'altitude_m' | 'accuracy_m' | 'pressure_hpa'
>;

const toPathPoint = (row: PathRow): PathPoint => ({
  recordedAt: row.recorded_at,
  lat: row.lat,
  lng: row.lng,
  altitudeM: row.altitude_m,
  accuracyM: row.accuracy_m,
  pressureHpa: row.pressure_hpa,
});

/** All of a hike's points in order, with only the columns stats need. */
export async function getTrackPath(db: Tx, hikeId: string): Promise<PathPoint[]> {
  const rows = await db.getAllAsync<PathRow>(
    `SELECT recorded_at, lat, lng, altitude_m, accuracy_m, pressure_hpa
     FROM track_points WHERE hike_id = ? ORDER BY seq`,
    [hikeId],
  );
  return rows.map(toPathPoint);
}

/** A point as the GPS gave it, with the speed and heading smoothTrack uses. */
export type RecordedPoint = PathPoint & {
  speedMps: number | null;
  headingDeg: number | null;
};

/**
 * getTrackPath for a hike that isn't finished yet, so still has to be
 * smoothed. Take the extra fields off again with toPath once that's done.
 */
export async function getRecordedPath(db: Tx, hikeId: string): Promise<RecordedPoint[]> {
  type Row = PathRow & { speed_mps: number | null; heading_deg: number | null };
  const rows = await db.getAllAsync<Row>(
    `SELECT recorded_at, lat, lng, altitude_m, accuracy_m, pressure_hpa, speed_mps, heading_deg
     FROM track_points WHERE hike_id = ? ORDER BY seq`,
    [hikeId],
  );
  return rows.map((row) => ({
    ...toPathPoint(row),
    speedMps: row.speed_mps,
    headingDeg: row.heading_deg,
  }));
}

/** Recorded points without the speed and heading, the same as getTrackPath gives. */
export function toPath(points: readonly RecordedPoint[]): PathPoint[] {
  return points.map(({ speedMps, headingDeg, ...point }) => point);
}

/** The hike's newest points, at most `limit`, oldest first. Doesn't read the rest. */
export async function getNewestTrackPoints(
  db: Tx,
  hikeId: string,
  limit: number,
): Promise<PathPoint[]> {
  const rows = await db.getAllAsync<PathRow>(
    `SELECT recorded_at, lat, lng, altitude_m, accuracy_m, pressure_hpa
     FROM track_points WHERE hike_id = ? ORDER BY seq DESC LIMIT ?`,
    [hikeId, limit],
  );
  return rows.map(toPathPoint).reverse();
}

/**
 * Deletes a hike's points before `from` and after `to`, and numbers the rest
 * from 0 again: uploading counts on seqs without gaps. Several statements, so
 * only inside a transaction (see tracking/save-hike.ts).
 */
export async function keepTrackPoints(
  tx: Tx,
  hikeId: string,
  from: number,
  to: number,
): Promise<void> {
  await tx.runAsync('DELETE FROM track_points WHERE hike_id = ? AND (seq < ? OR seq > ?)', [
    hikeId,
    from,
    to,
  ]);
  if (from === 0) return;
  // In two moves, first to numbers past all of them: (hike_id, seq) must be
  // unique after every single row, and SQLite doesn't promise in which order
  // it updates them, so moving straight down could land on one not moved yet.
  const away = to + 1;
  await tx.runAsync('UPDATE track_points SET seq = seq + ? WHERE hike_id = ?', [away, hikeId]);
  await tx.runAsync('UPDATE track_points SET seq = seq - ? WHERE hike_id = ?', [
    away + from,
    hikeId,
  ]);
}

/** How many points the hike has. Seqs have no gaps, so they run 0 to count - 1. */
export async function countTrackPoints(db: Db, hikeId: string): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM track_points WHERE hike_id = ?',
    [hikeId],
  );
  return row?.n ?? 0;
}

/** The hike's newest saved point, or null if it has none yet. */
export async function getLastTrackPoint(db: Tx, hikeId: string): Promise<TrackPoint | null> {
  const row = await db.getFirstAsync<TrackPointRow>(
    `SELECT seq, recorded_at, lat, lng, altitude_m, accuracy_m, speed_mps, pressure_hpa
     FROM track_points WHERE hike_id = ? ORDER BY seq DESC LIMIT 1`,
    [hikeId],
  );
  return row ? toTrackPoint(row) : null;
}

/** A hike's points in order, starting at `fromSeq`. Sync reads them in pages of 500. */
export async function getTrackPoints(
  db: Db,
  hikeId: string,
  fromSeq = 0,
  limit = 500,
): Promise<TrackPoint[]> {
  const rows = await db.getAllAsync<TrackPointRow>(
    `SELECT seq, recorded_at, lat, lng, altitude_m, accuracy_m, speed_mps, pressure_hpa
     FROM track_points WHERE hike_id = ? AND seq >= ? ORDER BY seq LIMIT ?`,
    [hikeId, fromSeq, limit],
  );
  return rows.map(toTrackPoint);
}

function toTrackPoint(row: TrackPointRow): TrackPoint {
  return {
    seq: row.seq,
    recordedAt: row.recorded_at,
    lat: row.lat,
    lng: row.lng,
    altitudeM: row.altitude_m,
    accuracyM: row.accuracy_m,
    speedMps: row.speed_mps,
    pressureHpa: row.pressure_hpa,
  };
}
