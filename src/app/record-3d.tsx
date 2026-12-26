import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';

import { Live3DRideCard } from '@/features/record/live-3d-ride-card';
import { Live3DView } from '@/features/record/live-3d-view';
import { CloseButton } from '@/features/replay/close-button';
import { replayPalette as colors } from '@/features/replay/replay-colors';

/**
 * The mountains around the hiker, from the "3D" button on Record's map. Opens
 * over the tabs, dark in both themes like its map. Recording has nothing to do
 * with this screen and carries on under it.
 */
export default function Record3DScreen() {
  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <StatusBar style="light" />
      <Live3DView />
      <Live3DRideCard />
      <CloseButton label="Close 3D view" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
});
