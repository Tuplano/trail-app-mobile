import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { X } from '@/components/ui/icons';

import { replayPalette as colors } from './replay-colors';

/** The X at the top left of a full-screen 3D map: back to where it was opened. */
export function CloseButton({ label }: { label: string }) {
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        styles.close,
        { top: insets.top + 10, backgroundColor: pressed ? colors.hover : colors.glass },
      ]}>
      <X size={20} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  close: {
    position: 'absolute',
    left: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
