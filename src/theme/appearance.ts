import type { Appearance } from '@/db/settings';

/**
 * What to pass to React Native's Appearance.setColorScheme for a theme
 * setting. 'unspecified' drops the app's override, so the app (and native
 * parts: status bar, tab bar, map controls) follows the phone's setting.
 */
export function colorSchemeFor(appearance: Appearance): 'dark' | 'light' | 'unspecified' {
  return appearance === 'system' ? 'unspecified' : appearance;
}
