import type { Db } from './types';

/** The app's theme: follow the phone's setting, or always dark or light. */
export type Appearance = 'system' | 'dark' | 'light';

const APPEARANCES: readonly Appearance[] = ['system', 'dark', 'light'];

/** How distances and heights show: km and m, or miles and feet. Stored values are always meters. */
export type Units = 'metric' | 'imperial';

const UNITS: readonly Units[] = ['metric', 'imperial'];

/** A saved value if it's one of `allowed`, else the default (e.g. one from a newer app version). */
function oneOf<T extends string>(saved: string | undefined, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(saved ?? '') ? (saved as T) : fallback;
}

/**
 * Each setting with its type and its value until the hiker changes it.
 * Kept in SQLite (not only in memory) so the upload code, which can run
 * without any screen, reads the same value the Settings screen shows.
 */
export type Settings = {
  /** Wait for Wi-Fi before uploading photos. Hikes upload on any connection. */
  photosOnWifiOnly: boolean;
  appearance: Appearance;
  units: Units;
};

/**
 * As in the design: photos wait for Wi-Fi unless the hiker turns it off, the
 * app is dark (the brand is dark-first) until the hiker picks another theme,
 * and distances are in km.
 */
export const DEFAULT_SETTINGS: Settings = {
  photosOnWifiOnly: true,
  appearance: 'dark',
  units: 'metric',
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
    appearance: oneOf(saved.appearance, APPEARANCES, DEFAULT_SETTINGS.appearance),
    units: oneOf(saved.units, UNITS, DEFAULT_SETTINGS.units),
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
