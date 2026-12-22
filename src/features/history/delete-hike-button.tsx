import { useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Trash } from '@/components/ui/icons';
import type { Hike } from '@/db/hikes';
import { useHikeRewards } from '@/features/achievements/progress-api';
import { useSyncStatusStore } from '@/sync/sync-status-store';
import { useColors } from '@/theme/use-colors';

import { deleteHikeFromHistory } from './delete-hike';
import { deleteHikeMessage } from './delete-hike-message';

/**
 * "Delete hike" with an "are you sure", like Delete account. If the hike
 * can't be deleted it says so and can be tapped again.
 */
export function DeleteHikeButton({
  hike,
  shared,
  postOnServer,
  onDeleted,
}: {
  hike: Hike;
  shared: boolean;
  postOnServer: boolean;
  onDeleted: () => void;
}) {
  const colors = useColors();
  const online = useSyncStatusStore((s) => s.online);
  // The same data as "This hike earned" above, so nothing extra is fetched.
  const rewards = useHikeRewards(hike.id, hike.syncStatus === 'synced');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A ref, because a second quick tap comes before the screen shows `busy`.
  const deleting = useRef(false);

  const remove = async () => {
    if (deleting.current) return;
    deleting.current = true;
    setBusy(true);
    try {
      await deleteHikeFromHistory(hike.id);
      onDeleted(); // stays busy: the screen closes
    } catch (e) {
      console.warn('Could not delete the hike', e);
      setError("Couldn't delete this hike. Please try again.");
      setBusy(false);
      deleting.current = false;
    }
  };

  const confirm = () => {
    setError(null);
    const message = deleteHikeMessage({
      hike,
      shared,
      postOnServer,
      rewards: rewards.data,
      online,
    });
    Alert.alert('Delete this hike?', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void remove() },
    ]);
  };

  return (
    <View style={styles.block}>
      <FormError message={error} />
      <Button
        label="Delete hike"
        variant="danger"
        icon={<Trash size={18} color={colors.err} />}
        onPress={confirm}
        loading={busy}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: 10,
  },
});
