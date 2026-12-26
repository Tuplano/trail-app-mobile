import { router, useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FormError } from '@/components/ui/form-error';
import { useLiveTrackStore } from '@/tracking/live-track-store';
import { useRecorderStore } from '@/tracking/recorder-store';

import { VehicleCard } from './vehicle-card';

/**
 * Record's vehicle card, over the 3D view. That view covers Record, and with
 * the app open there is no notification, so without this nobody would see the
 * warning. Finish goes back to Record, which asks for the hike's name.
 */
export function Live3DRideCard() {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const status = useRecorderStore((s) => s.status);
  const saving = useRecorderStore((s) => s.saving);
  const inVehicle = useLiveTrackStore((s) => s.ride.showing);
  const [failed, setFailed] = useState(false);

  // Only while this screen is in front: someone who closed it while Finish was
  // still saving is on Record already, and must not be taken back once more.
  const finished = focused && status === 'finished';
  useEffect(() => {
    if (!finished) return;
    if (router.canGoBack()) router.back();
    else router.replace('/record');
  }, [finished]);

  if (status !== 'recording' || !inVehicle) return null;

  const finish = () => {
    setFailed(false);
    useRecorderStore
      .getState()
      .finish()
      .catch((error: unknown) => {
        console.warn('Recorder change failed', error);
        setFailed(true);
      });
  };

  return (
    // Below the close button. Scrolls when large text makes it too tall; the
    // map beside and below it can still be moved.
    <View
      pointerEvents="box-none"
      style={[styles.place, { top: insets.top + 60, bottom: insets.bottom + 14 }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="never"
        alwaysBounceVertical={false}>
        <VehicleCard
          saving={saving}
          onFinish={finish}
          onKeep={useLiveTrackStore.getState().dismissRide}
        />
        <FormError message={failed ? "Couldn't save that change. Please try again." : null} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  place: {
    position: 'absolute',
    left: 14,
    right: 14,
  },
  scroll: {
    flexGrow: 0,
  },
  content: {
    gap: 10,
  },
});
