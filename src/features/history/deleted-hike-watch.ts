import { queryClient } from '@/api/query-client';
import { MY_BADGES_KEY, MY_STATS_KEY } from '@/features/achievements/achievements-api';
import { AFTER_UPLOAD_MS } from '@/features/achievements/badge-watch';
import { MY_PROGRESS_KEY } from '@/features/achievements/progress-api';
import { useSyncStatusStore } from '@/sync/sync-status-store';

/** The posts lists and the post count on profiles: right as soon as the hike is gone. */
function refreshPosts(): void {
  for (const queryKey of [['feed'], ['user-posts'], ['profile']]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/** Everything the server works out from hikes. */
function refreshRewards(): void {
  // Not on screen (the deleted hike's among them): dropped, to load fresh.
  queryClient.removeQueries({ queryKey: ['hike-rewards'], type: 'inactive' });
  for (const queryKey of [MY_STATS_KEY, MY_BADGES_KEY, MY_PROGRESS_KEY, ['hike-rewards']]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/**
 * After the server has deleted a hike or a post, or changed a hike's name or
 * who can see it, reloads what showed it. After a deleted hike, XP and
 * badges are worked out again a little later there, like after an upload, so
 * those are asked for a few times. Returns a function that stops watching.
 */
export function watchForDeletedHikes(): () => void {
  let timers: ReturnType<typeof setTimeout>[] = [];
  const clear = () => {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
  };
  const unsubscribe = useSyncStatusStore.subscribe((now, before) => {
    if (now.lastChangeAt !== null && now.lastChangeAt !== before.lastChangeAt) refreshPosts();
    if (now.lastDeleteAt === null || now.lastDeleteAt === before.lastDeleteAt) return;
    refreshPosts();
    clear(); // counted from the last deletion
    timers = AFTER_UPLOAD_MS.map((ms) => setTimeout(refreshRewards, ms));
  });
  return () => {
    unsubscribe();
    clear();
  };
}
