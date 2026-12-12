import type { Db } from './types';

/** The app's theme: follow the phone's setting, or always dark or light. */
export type Appearance = 'system' | 'dark' | 'light';

const APPEARANCES: readonly Appearance[] = ['system', 'dark', 'light'];

/**
 * Each setting with its type and its value until the hiker changes it.
 * Kept in SQLite (not only in memory) so the upload code, which can run
 * without any screen, reads the same value the Settings screen shows.
 */
export type Settings = {
  /** Wait for Wi-Fi before uploading photos. Hikes upload on any connection. */
  photosOnWifiOnly: boolean;
  appearance: Appearance;
};

/**
 * As in the design: photos wait for Wi-Fi unless the hiker turns it off, and
 * the app is dark (the brand is dark-first) until the hiker picks another theme.
 */
export const DEFAULT_SETTINGS: Settings = {
  photosOnWifiOnly: true,
  appearance: 'dark',
};

/** Every setting, with the default for any the hiker never changed. */
export async function getSettings(db: Db): Promise<Settings> {
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT * FROM settings');
  const saved = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  return {
    photosOnWifiOnly:
      saved.photosOnWifiOnly === undefined
        ? DEFAULT_SETTINGS.photosOnWifiOnly
        : saved.photosOnWifiOnly === 'true',
    // An unknown value (e.g. from a newer app version) falls back to the default.
    appearance: (APPEARANCES as readonly string[]).includes(saved.appearance)
      ? (saved.appearance as Appearance)
      : DEFAULT_SETTINGS.appearance,
  };
}

/** Saves one setting. */
export async function setSetting<K extends keyof Settings>(
  db: Db,
  key: K,
  value: Settings[K],
): Promise<void> {
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
    [key, String(value)],
  );
}
