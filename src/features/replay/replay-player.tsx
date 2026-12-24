import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/text';
import { radius } from '@/theme/tokens';

import type { PlayClock } from './play-clock';
import { replayPalette as colors } from './replay-colors';
import { CONTROLS_HEIGHT, ReplayControls } from './replay-controls';
import { ReplayMapFlat } from './replay-map-flat';
import { ReplayMapMountains } from './replay-map-mountains';
import { LOAD_TIMEOUT_MS, nextMode, START_IN_3D } from './replay-mode';
import { replaySubtitle } from './replay-numbers';
import { momentAt, type Replay, withHeights } from './timeline';
import { usePlayClock, useProgress } from './use-play-clock';

/** The title's height below the status bar. */
export const TITLE_HEIGHT = 64;

/**
 * Plays a replay: the 3D map, or the simple one when that can't be shown or
 * the hiker prefers it, with the title and controls over it.
 *
 * It starts by itself once the map shows, unless the phone asks for less
 * motion. Touching the map does nothing: the camera has a path to follow, and
 * the bar below goes to any moment.
 */
export function ReplayPlayer({
  replay: plan,
  title,
  by,
}: {
  replay: Replay;
  title: string;
  by: string | null;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const lessMotion = useReducedMotion();
  const { clock, play, pause, seek } = usePlayClock();
  const [mode, send] = useReducer(nextMode, START_IN_3D);
  const [profile, setProfile] = useState<number[] | null>(null);
  // Whether to play once the map is ready: at first, and after a switch mid-play.
  const playWhenReady = useRef(!lessMotion);

  // Only the numbers use the map's heights; the 3D page keeps the plan it got.
  const replay = useMemo(() => (profile ? withHeights(plan, profile) : plan), [plan, profile]);
  const view = useMemo(
    () => ({
      width,
      height,
      top: insets.top + TITLE_HEIGHT,
      bottom: insets.bottom + CONTROLS_HEIGHT,
    }),
    [width, height, insets.top, insets.bottom],
  );

  // Nothing plays while nobody is looking.
  useFocusEffect(useCallback(() => pause, [pause]));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') pause();
    });
    return () => subscription.remove();
  }, [pause]);

  const waitingFor3D = mode.map === '3d' && !mode.ready;
  useEffect(() => {
    if (!waitingFor3D) return;
    const timer = setTimeout(() => send({ type: 'timeout' }), LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [waitingFor3D]);

  useEffect(() => {
    if (!mode.ready || !playWhenReady.current) return;
    playWhenReady.current = false;
    if (AppState.currentState === 'active') play();
  }, [mode.ready, play]);

  // A map that takes over goes on where the other one stopped.
  const holdForNextMap = () => {
    if (clock.playing) playWhenReady.current = true;
    pause();
  };
  const fall = () => {
    holdForNextMap();
    send({ type: 'failed' });
  };
  // The page keeps the functions of its first render.
  const latestFall = useRef(fall);
  useEffect(() => {
    latestFall.current = fall;
  });

  const on3DReady = useCallback(async () => send({ type: 'ready', map: '3d' }), []);
  const onFlatReady = useCallback(() => send({ type: 'ready', map: 'simple' }), []);
  const onHeights = useCallback(async (heights: number[]) => setProfile(heights), []);
  const onFail = useCallback(async (why: string) => {
    console.warn('The 3D replay stopped', why);
    latestFall.current();
  }, []);

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <View
        style={styles.map}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        {mode.map === '3d' ? (
          <ReplayMapMountains
            replay={plan}
            clock={clock}
            ready={mode.ready}
            view={view}
            turning={!lessMotion}
            onReady={on3DReady}
            onHeights={onHeights}
            onFail={onFail}
          />
        ) : (
          <ReplayMapFlat replay={plan} clock={clock} view={view} onReady={onFlatReady} />
        )}
      </View>

      <View
        style={[
          styles.top,
          {
            paddingTop: insets.top + 6,
            experimental_backgroundImage: `linear-gradient(${colors.bg} 20%, transparent)`,
          },
        ]}
        pointerEvents="box-none">
        <View style={styles.titleRow}>
          <View style={styles.titleText}>
            <Text
              variant="heading"
              style={{ color: colors.text }}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
              accessibilityRole="header">
              {title}
            </Text>
            <Subtitle replay={replay} clock={clock} by={by} />
          </View>
          <Pressable
            onPress={() => {
              holdForNextMap();
              send({ type: 'switch' });
            }}
            accessibilityRole="button"
            accessibilityLabel={mode.map === '3d' ? 'Show the simple map' : 'Show the 3D map'}
            hitSlop={8}
            style={({ pressed }) => [
              styles.switch,
              { borderColor: colors.line3, backgroundColor: pressed ? colors.hover : colors.glass },
            ]}>
            <Text variant="label" style={{ color: colors.text }} maxFontSizeMultiplier={1.3}>
              {mode.map === '3d' ? 'Simple map' : '3D'}
            </Text>
          </Pressable>
        </View>
        {mode.failed && (
          <View
            accessibilityLiveRegion="polite"
            style={[styles.note, { backgroundColor: colors.glass, borderColor: colors.line2 }]}>
            <Text variant="small" style={{ color: colors.text2 }}>
              3D needs internet. Showing the simple map.
            </Text>
          </View>
        )}
      </View>

      {!mode.ready && (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.accent} />
          <Text variant="small" style={{ color: colors.text2 }}>
            Loading the map…
          </Text>
        </View>
      )}

      <ReplayControls
        replay={replay}
        clock={clock}
        ready={mode.ready}
        mountains={mode.map === '3d'}
        bottomInset={insets.bottom}
        onPlay={play}
        onPause={pause}
        onSeek={seek}
      />
    </View>
  );
}

/** Apart, so its clock doesn't draw the whole player again every second. */
function Subtitle({ replay, clock, by }: { replay: Replay; clock: PlayClock; by: string | null }) {
  const progress = useProgress(clock, 200);
  const text = replaySubtitle(momentAt(replay, progress), by);
  if (text === null) return null;
  return (
    <Text
      variant="small"
      style={[styles.subtitle, { color: colors.muted }]}
      numberOfLines={1}
      maxFontSizeMultiplier={1.3}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  map: {
    ...StyleSheet.absoluteFill,
  },
  top: {
    paddingLeft: 60, // the close button, which the screen draws
    paddingRight: 14,
    paddingBottom: 22,
    gap: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
  },
  titleText: {
    flex: 1,
  },
  subtitle: {
    fontVariant: ['tabular-nums'],
  },
  switch: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  note: {
    alignSelf: 'flex-start',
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
});
