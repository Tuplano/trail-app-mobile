import { queryClient } from '@/api/query-client';
import { MY_BADGES_KEY, MY_STATS_KEY } from '@/features/achievements/achievements-api';
import { hikeRewardsKey, MY_PROGRESS_KEY } from '@/features/achievements/progress-api';
import { INITIAL_SYNC_SNAPSHOT, useSyncStatusStore } from '@/sync/sync-status-store';

import { watchForDeletedHikes } from '../deleted-hike-watch';

const { update } = useSyncStatusStore.getState();
const POSTS = [['feed'], ['user-posts', 'me'], ['profile', 'me']];
const REWARDS = [MY_STATS_KEY, MY_BADGES_KEY, MY_PROGRESS_KEY];
const outdated = (keys: readonly (readonly string[])[]) =>
  keys.map((key) => queryClient.getQueryState(key)?.isInvalidated);
const load = () => {
  for (const key of [...POSTS, ...REWARDS, hikeRewardsKey('h1')]) queryClient.setQueryData(key, {});
};

let stop: () => void;
beforeEach(() => {
  jest.useFakeTimers();
  update(INITIAL_SYNC_SNAPSHOT);
  load();
  stop = watchForDeletedHikes();
});
afterEach(() => {
  stop();
  queryClient.clear();
  jest.useRealTimers();
});

it('reloads posts at once, and XP and badges after the server had time to redo them', () => {
  update({ lastDeleteAt: 1 });
  expect(outdated(POSTS)).toEqual([true, true, true]);
  expect(outdated(REWARDS)).toEqual([false, false, false]);

  jest.advanceTimersByTime(4000);
  expect(outdated(REWARDS)).toEqual([true, true, true]);
  expect(queryClient.getQueryData(hikeRewardsKey('h1'))).toBeUndefined();

  load(); // loaded too early: the server was busy
  jest.advanceTimersByTime(8000);
  expect(outdated(REWARDS)).toEqual([true, true, true]);
});

it('reloads only posts after a post was deleted or a hike edited there', () => {
  update({ lastChangeAt: 1 });
  expect(outdated(POSTS)).toEqual([true, true, true]);
  jest.advanceTimersByTime(60_000);
  expect(outdated(REWARDS)).toEqual([false, false, false]);

  load();
  update({ lastUploadAt: 5 }); // something else changed
  update(INITIAL_SYNC_SNAPSHOT);
  expect(outdated(POSTS)).toEqual([false, false, false]);
});

it('does nothing after an upload, when the session ends, or once stopped', () => {
  update({ lastUploadAt: 1 });
  update({ lastDeleteAt: 1 });
  load();
  update(INITIAL_SYNC_SNAPSHOT); // what the end of a session does
  stop();
  update({ lastDeleteAt: 2 });
  jest.advanceTimersByTime(60_000);
  expect(outdated([...POSTS, ...REWARDS])).toEqual(Array(6).fill(false));
});
