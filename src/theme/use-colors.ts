import { useColorScheme } from 'react-native';

import { useSettingsStore } from '@/features/settings/settings-store';

import { resolveScheme } from './appearance';
import { type Palette, palettes } from './tokens';

/** The scheme the app is drawn in: the hiker's theme, or the phone's for "System". */
export function useScheme(): 'dark' | 'light' {
  const appearance = useSettingsStore((s) => s.settings.appearance);
  return resolveScheme(appearance, useColorScheme());
}

/** The colours for the current scheme (see useScheme). */
export function useColors(): Palette {
  return palettes[useScheme()];
}
