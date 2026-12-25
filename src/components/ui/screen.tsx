import { useHeaderHeight } from 'expo-router/react-navigation';
import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { type Edge, SafeAreaView } from 'react-native-safe-area-context';

import { useColors } from '@/theme/use-colors';

type ScreenProps = {
  children: ReactNode;
  /**
   * Tab screens skip the bottom edge: Android ends them above the tab bar, and
   * on iPhone they scroll behind it (see contentInsetAdjustmentBehavior below).
   */
  edges?: Edge[];
  contentStyle?: ViewStyle;
  /**
   * False for screens that fill the space themselves, e.g. with a map: a map
   * inside a scroll view fights it over drag gestures.
   */
  scroll?: boolean;
};

/** Page on the design's background, kept clear of the keyboard. Scrolls by default. */
export function Screen({
  children,
  edges = ['top', 'bottom'],
  contentStyle,
  scroll = true,
}: ScreenProps) {
  const colors = useColors();
  // The keyboard is measured from the top of the window, so the header above
  // this page has to be counted. 0 on screens without one.
  const headerHeight = useHeaderHeight();
  // On a scrolling page iPhone's ScrollView makes the room itself (below), so
  // padding here too would leave the space twice. Android pads either way: the
  // window no longer resizes for the keyboard, and its ScrollView scrolls the
  // focused field into view when it shrinks.
  const behavior = Platform.OS === 'ios' && scroll ? undefined : 'padding';

  return (
    <SafeAreaView edges={edges} style={[styles.flex, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={behavior}
        keyboardVerticalOffset={headerHeight}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={[styles.content, contentStyle]}
            // iPhone: lets the end of the page scroll clear of the floating tab bar.
            contentInsetAdjustmentBehavior="automatic"
            // iPhone: room to scroll past the keyboard, and scrolls to the field.
            automaticallyAdjustKeyboardInsets
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.flex, contentStyle]}>{children}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
  },
});
