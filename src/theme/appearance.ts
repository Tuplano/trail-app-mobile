import type { Appearance } from '@/db/settings';

/**
 * What to pass to React Native's Appearance.setColorScheme for a theme
 * setting. 'unspecified' drops the app's override, so the app (and native
 * parts: status bar, tab bar, map controls) follows the phone's setting.
 */
export function colorSchemeFor(appearance: Appearance): 'dark' | 'light' | 'unspecified' {
  return appearance === 'system' ? 'unspecified' : appearance;
}

/**
 * The scheme the screens are drawn in. A picked theme wins straight away;
 * only "System" waits on the phone (dark when it doesn't say, as the brand
 * is dark-first). Our colours come from this rather than from React
 * Native's scheme alone, because that one only updates once Android reports
 * the change back, which some phones do late or not at all.
 */
export function resolveScheme(
  appearance: Appearance,
  systemScheme: string | null | undefined,
): 'dark' | 'light' {
  if (appearance !== 'system') return appearance;
  return systemScheme === 'light' ? 'light' : 'dark';
}
