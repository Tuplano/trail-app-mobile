import type { Appearance } from '@/db/settings';

/**
 * The scheme the screens are drawn in. A picked theme wins straight away;
 * only "System" follows the phone (dark when it doesn't say, as the brand is
 * dark-first). The app never changes Android's own night mode, so the
 * phone's scheme here is always the phone's real setting.
 */
export function resolveScheme(
  appearance: Appearance,
  systemScheme: string | null | undefined,
): 'dark' | 'light' {
  if (appearance !== 'system') return appearance;
  return systemScheme === 'light' ? 'light' : 'dark';
}
