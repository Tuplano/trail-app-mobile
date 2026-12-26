import type { Db } from './types';

/**
 * Every schema change, in order. Never edit a migration that has shipped:
 * phones that already ran it won't run it again. Add a new one instead.
 *
 * Times are epoch milliseconds (INTEGER), the same unit the API uses for
 * points. Sync converts hike times to ISO strings when uploading.
 */
export const MIGRATIONS: readonly string[] = [
  // 1: hikes, their GPS points, and the upload queue.
  `
  CREATE TABLE hikes (
    id                TEXT PRIMARY KEY NOT NULL,  -- UUIDv7 made on the phone
    title             TEXT,
    status            TEXT NOT NULL DEFAULT 'recording'
                      CHECK (status IN ('recording', 'paused', 'finished')),
    started_at        INTEGER NOT NULL,
    ended_at          INTEGER,
    sync_status       TEXT NOT NULL DEFAULT 'pending'
                      CHECK (sync_status IN ('pending', 'syncing', 'synced', 'failed')),
    client_updated_at INTEGER NOT NULL,           -- last edit on the phone, sent with uploads
    -- Live stats, kept up to date while recording. The server's stats replace
    -- them in the history once it has processed the hike.
    distance_m        REAL NOT NULL DEFAULT 0,
    elevation_gain_m  REAL NOT NULL DEFAULT 0,
    moving_time_s     REAL NOT NULL DEFAULT 0
  );
  CREATE INDEX hikes_by_start ON hikes (started_at DESC);

  CREATE TABLE track_points (
    hike_id     TEXT NOT NULL REFERENCES hikes (id) ON DELETE CASCADE,
    seq         INTEGER NOT NULL CHECK (seq >= 0),  -- 0, 1, 2… with no gaps, like the API
    recorded_at INTEGER NOT NULL,                   -- GPS time
    lat         REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
    lng         REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
    altitude_m  REAL,
    accuracy_m  REAL,
    speed_mps   REAL,
    PRIMARY KEY (hike_id, seq)
  ) WITHOUT ROWID;

  CREATE TABLE outbox (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    kind            TEXT NOT NULL,     -- what to upload, e.g. 'hike'
    entity_id       TEXT NOT NULL,     -- which one, e.g. the hike id
    attempts        INTEGER NOT NULL DEFAULT 0,
    last_error      TEXT,
    next_attempt_at INTEGER NOT NULL,  -- don't retry before this time
    created_at      INTEGER NOT NULL,
    UNIQUE (kind, entity_id)           -- queue each thing once
  );
  CREATE INDEX outbox_by_due ON outbox (next_attempt_at);
  `,

  // 2: sharing a hike as a post (Stage 5). Who can see a hike is set on the
  // hike, as in the API; until it is shared it stays private.
  `
  ALTER TABLE hikes ADD COLUMN visibility TEXT NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('private', 'followers', 'public'));

  CREATE TABLE posts (
    id          TEXT PRIMARY KEY NOT NULL,        -- UUIDv7 made on the phone
    hike_id     TEXT NOT NULL UNIQUE              -- one post per hike, like the API
                REFERENCES hikes (id) ON DELETE CASCADE,
    caption     TEXT,
    created_at  INTEGER NOT NULL,
    sync_status TEXT NOT NULL DEFAULT 'pending'
                CHECK (sync_status IN ('pending', 'syncing', 'synced', 'failed'))
  );

  CREATE TABLE post_photos (
    id           TEXT PRIMARY KEY NOT NULL,       -- UUIDv7 made on the phone
    post_id      TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    position     INTEGER NOT NULL,                -- 0, 1, 2… order to show them in
    file_uri     TEXT NOT NULL,                   -- the app's own copy, until uploaded
    content_type TEXT NOT NULL,                   -- image/jpeg, image/png or image/webp
    size_bytes   INTEGER NOT NULL,
    upload_key   TEXT,                            -- storage key, once uploaded
    UNIQUE (post_id, position)
  );
  `,

  // 3: the hiker's settings, one row per setting. Values are text; see
  // settings.ts for each setting's type and default (a missing row means
  // the default).
  `
  CREATE TABLE settings (
    key   TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  ) WITHOUT ROWID;
  `,

  // 4: hikes imported from a GPX file (#47). Where a hike came from, as in
  // the API ('manual' hikes aren't made on the phone), and the app's copy of
  // the imported file, kept until the server has it.
  `
  ALTER TABLE hikes ADD COLUMN source TEXT NOT NULL DEFAULT 'recorded'
    CHECK (source IN ('recorded', 'imported'));
  ALTER TABLE hikes ADD COLUMN import_file_uri TEXT;
  `,

  // 5: air pressure (hPa) with each GPS fix, from the phone's barometer, as
  // in the API. Null on phones without one and for points saved before.
  `
  ALTER TABLE track_points ADD COLUMN pressure_hpa REAL;
  `,

  // 6: where a hike's numbers come from (#50.6). 'phone' while they are the
  // phone's own estimate; 'server' once the server has processed the hike
  // and its numbers (map heights, barometer) were saved over them.
  `
  ALTER TABLE hikes ADD COLUMN stats_source TEXT NOT NULL DEFAULT 'phone'
    CHECK (stats_source IN ('phone', 'server'));
  `,

  // 7: which account a hike belongs to (#13.1), so two accounts on one phone
  // each see and upload only their own hikes. Posts, points and photos belong
  // to a hike, so they follow it. NULL: saved before owners were recorded;
  // claimHikes() gives those to their owner after asking the server.
  `
  ALTER TABLE hikes ADD COLUMN user_id TEXT;
  CREATE INDEX hikes_by_user ON hikes (user_id, started_at DESC);
  `,

  // 8: the hike's post on the server, for hikes shared elsewhere (another
  // phone, before a reinstall) and downloaded here. The phone's own posts
  // are in the posts table; either one means "already shared" (#35.2).
  `
  ALTER TABLE hikes ADD COLUMN server_post_id TEXT;
  `,

  // 9: hikes deleted on this phone that the server hasn't deleted yet (F05).
  // The hike's own row is gone by then, so this keeps whose it was (for the
  // outbox), and stops the download of past hikes from bringing it back.
  `
  CREATE TABLE hike_deletions (
    hike_id    TEXT PRIMARY KEY NOT NULL,
    user_id    TEXT NOT NULL,
    deleted_at INTEGER NOT NULL
  );
  `,

  // 10: posts deleted on this phone that the server hasn't deleted yet (F06),
  // like hike_deletions. The hike's id is kept because the server allows one
  // post per hike: sharing it again has to wait for the deletion.
  `
  CREATE TABLE post_deletions (
    post_id    TEXT PRIMARY KEY NOT NULL,
    hike_id    TEXT NOT NULL,             -- its hike may not be on this phone
    user_id    TEXT NOT NULL,
    deleted_at INTEGER NOT NULL
  );
  `,

  // 11: which way the hiker was going at each GPS fix, in degrees from north,
  // for smoothing the track (tracking/smooth-track.ts). Null when the phone
  // didn't know, and for points saved before, imported or downloaded. It
  // stays on the phone: the API has no place for it.
  `
  ALTER TABLE track_points ADD COLUMN heading_deg REAL;
  `,
];

/** The schema version this build of the app expects. */
export const SCHEMA_VERSION = MIGRATIONS.length;

/**
 * Brings the database up to SCHEMA_VERSION. SQLite's user_version records how
 * many migrations have run. Each one runs in its own transaction together
 * with the version bump, so a crash mid-migration leaves the old schema intact.
 * Nothing else uses the database yet: getDb() waits for this.
 */
export async function migrate(db: Db): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;

  if (current > SCHEMA_VERSION) {
    throw new Error(
      `Database is at version ${current}, newer than this app (${SCHEMA_VERSION}). Update the app.`,
    );
  }

  for (let version = current + 1; version <= SCHEMA_VERSION; version++) {
    await db.withTransactionAsync(async (tx) => {
      await tx.execAsync(MIGRATIONS[version - 1]);
      await tx.execAsync(`PRAGMA user_version = ${version}`);
    });
  }
}

/** Per-connection settings, then migrations. Run once after opening. */
export async function prepareDatabase(db: Db): Promise<void> {
  // WAL makes small writes, like saving a GPS point, cheaper. Foreign keys are
  // off by default in SQLite and must be turned on for every connection.
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await migrate(db);
}
