import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { create } from 'zustand';

type Point = { x: number; y: number };

type Transition = {
  /** Where the circle grows from: the tapped option, in window coordinates. */
  point: Point | null;
  /** The background the screen fades through: the new theme's when it's known. */
  color: string;
  /** Switches the theme; called once the circle covers the screen. */
  apply: () => void;
};

type ThemeTransitionState = {
  current: Transition | null;
  start: (transition: Transition) => void;
  finish: () => void;
};

/** Starts a theme change from anywhere; ThemeTransition (in the root layout) plays it. */
export const useThemeTransition = create<ThemeTransitionState>()((set, get) => ({
  current: null,
  // A second tap mid-animation is dropped: the first one is still switching.
  start: (transition) => {
    if (!get().current) set({ current: transition });
  },
  finish: () => set({ current: null }),
}));

const GROW_MS = 420;
const FADE_MS = 320;
// Lets the screens re-render in the new colours under the cover before it fades.
const SETTLE_MS = 60;

/**
 * The theme change animation: a circle in the new background grows from the
 * tapped option until it covers the screen, the theme switches underneath,
 * then the circle fades away to show the new colours. Switching every colour
 * at once would otherwise flash. With "reduce motion" on, it just switches.
 */
export function ThemeTransition() {
  const current = useThemeTransition((s) => s.current);
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (!current) return;
    const { finish } = useThemeTransition.getState();
    if (reduceMotion) {
      current.apply();
      finish();
      return;
    }

    let settle: ReturnType<typeof setTimeout> | undefined;
    const reveal = () => {
      current.apply();
      settle = setTimeout(() => {
        opacity.value = withTiming(0, { duration: FADE_MS }, (done) => {
          if (done) scheduleOnRN(finish);
        });
      }, SETTLE_MS);
    };

    scale.value = 0;
    opacity.value = 1;
    scale.value = withTiming(1, { duration: GROW_MS, easing: Easing.out(Easing.cubic) }, (done) => {
      if (done) scheduleOnRN(reveal);
    });
    return () => clearTimeout(settle);
  }, [current, reduceMotion, scale, opacity]);

  const circleStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  if (!current) return null;

  // Big enough to reach the corner furthest from where it starts.
  const { x, y } = current.point ?? { x: width / 2, y: height / 2 };
  const r = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));

  return (
    // Catches taps while it plays, so nothing changes mid-switch.
    <View style={StyleSheet.absoluteFill} pointerEvents="auto">
      <Animated.View
        style={[
          styles.circle,
          { left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: r },
          { backgroundColor: current.color },
          circleStyle,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    position: 'absolute',
  },
});
