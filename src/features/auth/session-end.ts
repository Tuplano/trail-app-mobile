import { queryClient } from '@/api/query-client';
import { useBadgeNewsStore } from '@/features/achievements/badge-news-store';
import { INITIAL_SYNC_SNAPSHOT, useSyncStatusStore } from '@/sync/sync-status-store';
import { useLiveTrackStore } from '@/tracking/live-track-store';
import { useRecorderStore } from '@/tracking/recorder-store';

import { useAuthStore } from './auth-store';

/**
 * Forgets everything in memory that belongs to one account. Only memory: the
 * hikes on the phone stay, and a hike being recorded goes on being recorded.
 */
function forgetAccountInMemory(): void {
  useRecorderStore.getState().reset();
  useLiveTrackStore.getState().reset();
  queryClient.clear();
  useBadgeNewsStore.getState().reset();
  // Whether there is internet is about the phone, not the person.
  const { online, unmetered, update } = useSyncStatusStore.getState();
  update({ ...INITIAL_SYNC_SNAPSHOT, online, unmetered });
}

/**
 * Clears what the app holds in memory whenever a session ends, so the next
 * person never sees or changes anything of the last one's. A session can end
 * in several ways (Sign out, deleting the account, the server rejecting the
 * login while the app is in use), so this watches the auth store instead of
 * relying on each of them to remember.
 *
 * It runs at the very moment the user changes, before any screen redraws.
 * Opening the app, new tokens and new details of the same user change nothing.
 * Returns a function that stops it.
 *
 * Its own file, because the recorder uses the auth store, so the auth store
 * can't use the recorder.
 */
export function watchSessionEnd(): () => void {
  return useAuthStore.subscribe((now, before) => {
    if (before.user && now.user?.id !== before.user.id) forgetAccountInMemory();
  });
}
