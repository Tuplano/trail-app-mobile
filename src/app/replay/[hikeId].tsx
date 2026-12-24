import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { X } from '@/components/ui/icons';
import { Text } from '@/components/ui/text';
import { replayPalette as colors } from '@/features/replay/replay-colors';
import { ReplayPlayer } from '@/features/replay/replay-player';
import { NO_ROUTE, replayProblem, useReplaySource } from '@/features/replay/replay-source';
import { buildReplay } from '@/features/replay/timeline';

/**
 * A hike played back in about 30 seconds: a dot walks the route over 3D
 * mountains while the numbers count up. Yours or anyone's you may see. Opens
 * over the tabs, dark in both themes like its map.
 */
export default function ReplayScreen() {
  const { hikeId } = useLocalSearchParams<{ hikeId: string }>();
  const insets = useSafeAreaInsets();
  const source = useReplaySource(hikeId);
  const replay = useMemo(
    () => (source.data ? buildReplay(source.data.pieces, source.data) : null),
    [source.data],
  );
  const problem = source.isError ? replayProblem(source.error) : NO_ROUTE;

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <StatusBar style="light" />
      {source.isPending || (source.isFetching && !source.data) ? (
        <View style={styles.middle}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : source.data && replay ? (
        <ReplayPlayer replay={replay} title={source.data.title} by={source.data.by} />
      ) : (
        <View style={styles.middle}>
          <Text variant="heading" style={{ color: colors.text }}>
            {problem.title}
          </Text>
          <Text style={[styles.body, { color: colors.muted }]}>{problem.body}</Text>
          {problem.canRetry && (
            <Pressable
              onPress={() => void source.refetch()}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.retry,
                {
                  borderColor: colors.line,
                  backgroundColor: pressed ? colors.hover2 : 'transparent',
                },
              ]}>
              <Text style={{ color: colors.text }}>Try again</Text>
            </Pressable>
          )}
        </View>
      )}
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        accessibilityRole="button"
        accessibilityLabel="Close replay"
        hitSlop={6}
        style={({ pressed }) => [
          styles.close,
          { top: insets.top + 10, backgroundColor: pressed ? colors.hover : colors.glass },
        ]}>
        <X size={20} color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  middle: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 32,
  },
  body: {
    textAlign: 'center',
  },
  retry: {
    height: 48,
    justifyContent: 'center',
    paddingHorizontal: 24,
    marginTop: 8,
    borderWidth: 1,
    borderRadius: 24,
  },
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
