import { router } from 'expo-router';
import { useEffect } from 'react';

import AppTabs from '@/components/app-tabs';
import { watchForDeletedHikes } from '@/features/history/deleted-hike-watch';
import { usePushNotifications } from '@/features/notifications/use-push-notifications';
import { queueFinishedHikes } from '@/sync/queue-hikes';
import { startSync } from '@/sync/sync';
import { useRecorderStore } from '@/tracking/recorder-store';

/**
 * The signed-in part of the app: the bottom tabs (see AppTabs), plus jobs on
 * launch: picking an unfinished hike back up, starting the upload sync,
 * watching for deleted hikes and posts, and push notifications (see
 * usePushNotifications). Settings are read in the root layout, before any
 * screen shows.
 */
export default function AppLayout() {
  usePushNotifications();

  // Reload what showed a hike or post once the server has deleted or changed it.
  useEffect(() => watchForDeletedHikes(), []);

  useEffect(() => {
    let stopSync: (() => void) | undefined;
    let unmounted = false;

    // If the app was closed or crashed mid-hike, pick that hike back up and
    // show it, so the hiker doesn't land on History unaware it's still running.
    useRecorderStore
      .getState()
      .restore()
      .then(() => {
        if (useRecorderStore.getState().restored) router.navigate('/record');
      })
      .catch((error: unknown) => console.warn('Could not restore the recording', error))
      // Then queue any finished hike whose upload was never queued (e.g. the
      // app crashed right after Finish, or restore just finished a stale one),
      // and start uploading whenever the phone is online.
      .finally(async () => {
        await queueFinishedHikes();
        if (!unmounted) stopSync = startSync();
      });

    // Signing out unmounts this layout: stop syncing (uploads need a session).
    return () => {
      unmounted = true;
      stopSync?.();
    };
  }, []);

  return <AppTabs />;
}
