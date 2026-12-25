import type { Appearance } from '@/db/settings';

/**
 * The scheme the screens are drawn in. A picked theme wins straight away;
 * only "System" follows the phone (dark when it doesn't say, as the brand is
 * dark-first).
 *
 * `systemScheme` is what the phone tells the app. On Android that is always
 * the phone's real setting, as the app never changes its night mode. On
 * iPhone it is the picked theme while one is forced (see
 * systemSchemeOverride); after going back to "System" the phone's own setting
 * is reported again a moment later, and the screens redraw with it.
 */
export function resolveScheme(
  appearance: Appearance,
  systemScheme: string | null | undefined,
): 'dark' | 'light' {
  if (appearance !== 'system') return appearance;
  return systemScheme === 'light' ? 'light' : 'dark';
}

/**
 * What to tell the phone to draw its own pieces in (keyboard, alerts, the tab
 * bar, back buttons): the picked theme, or 'unspecified' to hand them back to
 * the phone's setting for "System". Null means don't tell it anything, which
 * is the case on Android: there it restarts night mode and the whole app
 * redraws.
 */
export function systemSchemeOverride(
  os: string,
  appearance: Appearance,
): 'dark' | 'light' | 'unspecified' | null {
  if (os !== 'ios') return null;
  return appearance === 'system' ? 'unspecified' : appearance;
}
