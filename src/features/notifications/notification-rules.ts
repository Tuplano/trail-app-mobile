import { RIDE_WARNING_TYPE } from '@/tracking/ride-warning-type';

/**
 * Whether the app may show notifications:
 * - 'on': allowed.
 * - 'ask': not decided yet, so the phone can still show its "Allow" prompt.
 * - 'off': refused. The phone won't ask again, so only its Settings can change it.
 */
export type NotificationAccess = 'on' | 'ask' | 'off';

export function notificationAccess(permission: {
  granted: boolean;
  canAskAgain: boolean;
}): NotificationAccess {
  if (permission.granted) return 'on';
  return permission.canAskAgain ? 'ask' : 'off';
}

/**
 * Whether getting a push token failed because this build has no Firebase set
 * up (no `googleServicesFile` in app.json). Android pushes go through
 * Firebase, so this won't change until a new build has it: the app should
 * stop trying for this run instead of retrying on every foreground. Other
 * failures (offline, Firebase briefly unreachable) are worth retrying.
 */
export function isPushServiceMissing(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.message.includes('googleServicesFile') ||
    error.message.includes('FirebaseApp is not initialized')
  );
}

/** The kinds of notification the API sends (trail-app-api NOTIFICATION_TYPES). */
const PROFILE_NEWS = new Set(['achievement_unlocked', 'level_up', 'rank_up']);

/**
 * What a notification is about, from the data the API puts in it:
 * `{ type, notificationId, code, hikeId }` for a badge,
 * `{ type, notificationId, level }` for a new level. Or from the app itself:
 * `{ type }` for the warning about recording a ride, which opens Record and
 * which the server knows nothing about. Returns null for
 * anything else (an older or newer kind the app doesn't know).
 *
 * The API's kinds open Profile, where the level and stamps are. The badge
 * unlock screen (task #44) will open in its place for a badge.
 */
export function notificationTarget(
  data: unknown,
):
  | { href: '/profile'; notificationId: string | null }
  | { href: '/record'; notificationId: null }
  | null {
  if (typeof data !== 'object' || data === null) return null;
  const { type, notificationId } = data as Record<string, unknown>;
  if (type === RIDE_WARNING_TYPE) return { href: '/record', notificationId: null };
  if (typeof type !== 'string' || !PROFILE_NEWS.has(type)) return null;
  return {
    href: '/profile',
    notificationId: typeof notificationId === 'string' ? notificationId : null,
  };
}
