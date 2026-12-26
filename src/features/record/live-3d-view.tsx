import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/text';
import { MAP_CREDITS, TERRAIN_CREDIT } from '@/config/replay-map';
import { replayPalette as colors } from '@/features/replay/replay-colors';
import { Credits, NumbersRow } from '@/features/replay/replay-controls';
import { LOAD_TIMEOUT_MS } from '@/features/replay/replay-mode';
import { useUnits } from '@/features/settings/settings-store';
import { useSyncStatusStore } from '@/sync/sync-status-store';
import { useLiveTrackStore } from '@/tracking/live-track-store';
import { useRecorderStore } from '@/tracking/recorder-store';
import { radius } from '@/theme/tokens';

import { dotTarget } from './glide';
import { Live3DMap } from './live-3d-map';
import { FIRST_PAGE, live3DProblem, live3DScreen, next3DMode } from './live-3d-mode';
import { live3DNumbers } from './live-3d-numbers';
import { useHere } from './use-here';
import { useLocationAccess } from './use-location-access';

/** The close button's part of the screen, below the status bar. */
const TOP_HEIGHT = 60;
/** The numbers' part, without the phone's own bottom edge. */
const PANEL_HEIGHT = 136;

const CREDITS = [...MAP_CREDITS, TERRAIN_CREDIT];

/**
 * Real 3D mountains around the hiker, with their line, their dot and how high
 * they are. It only reads what the recorder shows on Record, so opening,
 * closing or failing changes nothing about the recording.
 */
export function Live3DView() {
  const insets = useSafeAreaInsets();
  const units = useUnits();
  const still = useReducedMotion();
  const status = useRecorderStore((s) => s.status);
  const stats = useLiveTrackStore((s) => s.stats);
  const path = useLiveTrackStore((s) => s.path);
  const online = useSyncStatusStore((s) => s.online);
  const { access } = useLocationAccess();
  const here = useHere(true, { standing: status === 'idle', recheck: access });
  const [mode, send] = useReducer(next3DMode, FIRST_PAGE);
  // What a page said about the ground, and which page: a new one starts over.
  const [ground, setGround] = useState<{
    page: number;
    heightM: number | null;
    mountains: boolean;
  } | null>(null);

  const recording = status === 'recording';
  const target = dotTarget({ recording, path, here });
  const [lng, lat] = target?.spot ?? [null, null];
  // The same object while the place is the same, or each GPS fix would be
  // sent to the page, also when only its accuracy changed.
  const spot = useMemo<[number, number] | null>(
    () => (lng === null || lat === null ? null : [lng, lat]),
    [lng, lat],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      // Not on 'inactive', which is only a glance at the notifications.
      if (state === 'background') send({ type: 'background' });
      else if (state === 'active') send({ type: 'foreground' });
    });
    return () => subscription.remove();
  }, []);

  const screen = live3DScreen({ mode, online, access, spotKnown: spot !== null });
  const loading = screen === 'loading' && !mode.hidden;
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => send({ type: 'timeout' }), LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [loading, mode.page]);

  const { page } = mode;
  const onReady = useCallback(async () => send({ type: 'ready' }), []);
  const onGround = useCallback(
    async (heightM: number | null, mountains: boolean) => setGround({ page, heightM, mountains }),
    [page],
  );
  const onFail = useCallback(async (why: string) => {
    console.warn('The 3D view stopped', why);
    send({ type: 'failed' });
  }, []);
  const covered = useMemo(
    () => ({ top: insets.top + TOP_HEIGHT, bottom: insets.bottom + PANEL_HEIGHT }),
    [insets.top, insets.bottom],
  );

  const problem = live3DProblem(screen, recording);
  if (problem) {
    return (
      <View style={styles.middle}>
        <Text variant="heading" style={[styles.center, { color: colors.text }]}>
          {problem.title}
        </Text>
        <Text style={[styles.center, { color: colors.muted }]}>{problem.body}</Text>
        {problem.canRetry && (
          <PlainButton label="Try again" onPress={() => send({ type: 'retry' })} />
        )}
        <PlainButton
          label="Back to the map"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        />
      </View>
    );
  }

  const known = ground?.page === page ? ground : null;
  const inProgress = recording || status === 'paused';
  return (
    <View style={styles.screen}>
      {spot && !mode.hidden && (
        <Live3DMap
          key={page}
          path={path}
          spot={spot}
          ready={screen === 'map'}
          still={still}
          covered={covered}
          onReady={onReady}
          onGround={onGround}
          onFail={onFail}
        />
      )}

      {screen === 'map' && known?.mountains === false && (
        <View
          accessibilityLiveRegion="polite"
          style={[
            styles.note,
            {
              top: insets.top + 10,
              backgroundColor: colors.glass,
              borderColor: colors.line2,
            },
          ]}>
          <Text variant="small" style={{ color: colors.text2 }}>
            {"Can't show the mountains right now."}
          </Text>
        </View>
      )}

      {screen !== 'map' && (
        <View style={styles.loading} pointerEvents="none" accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.accent} />
          <Text variant="small" style={{ color: colors.text2 }}>
            {screen === 'locating' ? 'Finding where you are…' : 'Loading the map…'}
          </Text>
        </View>
      )}

      <View
        pointerEvents="box-none"
        style={[
          styles.panel,
          {
            paddingBottom: 14 + insets.bottom,
            experimental_backgroundImage: `linear-gradient(transparent, ${colors.bg} 42%)`,
          },
        ]}>
        <Credits credits={CREDITS} />
        <NumbersRow
          numbers={live3DNumbers(known?.heightM ?? null, inProgress ? stats : null, units)}
        />
      </View>
    </View>
  );
}

function PlainButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        { borderColor: colors.line, backgroundColor: pressed ? colors.hover2 : 'transparent' },
      ]}>
      <Text style={{ color: colors.text }}>{label}</Text>
    </Pressable>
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
  center: {
    textAlign: 'center',
  },
  button: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 24,
    marginTop: 8,
    borderWidth: 1,
    borderRadius: 24,
  },
  note: {
    position: 'absolute',
    left: 60, // the close button, which the screen draws
    right: 14,
    borderWidth: 1,
    borderRadius: radius.input,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  loading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: 12,
    paddingTop: 36, // the fade, before anything to read
    paddingHorizontal: 18,
  },
});
