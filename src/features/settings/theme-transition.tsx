import { createRef, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View, type ViewInstance } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import { scheduleOnRN } from 'react-native-worklets';
import { create } from 'zustand';

type Point = { x: number; y: number };

type Transition = {
  /** Where the circle grows from: the tapped option, in window coordinates. */
  point: Point | null;
  /** Switches the theme; called while the old screen's picture covers the app. */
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

/** The view holding the whole app (not this overlay), which the pictures are taken of. */
export const themeSnapshotTarget = createRef<ViewInstance>();

const REVEAL_MS = 450;
/** A few frames, so the screens and native bars redraw in the new colours. */
const REDRAW_MS = 60;
/** Gives up waiting for a picture to show after this, rather than hanging. */
const LOAD_TIMEOUT_MS = 400;

// Slightly lower quality encodes faster; the pictures only show for half a second.
const snapshot = () =>
  captureRef(themeSnapshotTarget, { format: 'jpg', quality: 0.8, result: 'tmpfile' });
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The theme change animation, a circular reveal: the new theme shows inside
 * a circle that grows from the tapped option, while the old theme stays
 * outside it, so each part changes as the edge passes over it.
 *
 * React Native can't draw a screen twice, so it works with pictures: one of
 * the old screen covers the app (it looks the same) while the theme switches
 * underneath, then one of the new screen is shown inside the growing circle.
 * Once the circle covers everything the pictures go, and the live app below
 * is already in the new theme. With "reduce motion" on, or if a picture
 * fails, the theme just switches.
 */
export function ThemeTransition() {
  const current = useThemeTransition((s) => s.current);
  const reduceMotion = useReducedMotion();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [shots, setShots] = useState<{ old: string; next: string | null } | null>(null);
  const radius = useSharedValue(0);
  // Resolves when the picture with this uri has drawn.
  const onShown = useRef<{ uri: string; resolve: () => void } | null>(null);

  const { width, height } = size;
  const { x, y } = current?.point ?? { x: width / 2, y: height / 2 };
  // Big enough to reach the corner furthest from where it starts.
  const fullRadius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));

  useEffect(() => {
    if (!current) return;
    let applied = false;
    const apply = () => {
      if (!applied) {
        applied = true;
        current.apply();
      }
    };
    const taken: string[] = [];

    const shown = (uri: string) =>
      Promise.race([
        new Promise<void>((resolve) => {
          onShown.current = { uri, resolve };
        }),
        wait(LOAD_TIMEOUT_MS),
      ]);

    const play = async () => {
      if (reduceMotion || fullRadius === 0) return;
      const old = await snapshot();
      taken.push(old);
      setShots({ old, next: null });
      await shown(old);

      apply();
      await wait(REDRAW_MS);
      const next = await snapshot();
      taken.push(next);
      radius.value = 0;
      setShots({ old, next });
      await shown(next);

      await new Promise<void>((resolve) => {
        radius.value = withTiming(
          fullRadius,
          { duration: REVEAL_MS, easing: Easing.inOut(Easing.cubic) },
          () => scheduleOnRN(resolve),
        );
      });
    };

    play()
      .catch((error: unknown) => console.warn('Theme transition failed', error))
      .finally(() => {
        apply();
        setShots(null);
        onShown.current = null;
        taken.forEach(releaseCapture);
        useThemeTransition.getState().finish();
      });
    // fullRadius is read once per transition, at its start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, reduceMotion, radius]);

  const markShown = (uri: string) => {
    if (onShown.current?.uri === uri) onShown.current.resolve();
  };

  const circleStyle = useAnimatedStyle(() => {
    const r = radius.value;
    return { left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: r };
  }, [x, y]);
  // Holds the new picture still while the circle around it grows.
  const pictureStyle = useAnimatedStyle(
    () => ({ left: radius.value - x, top: radius.value - y }),
    [x, y],
  );

  return (
    <View
      style={StyleSheet.absoluteFill}
      // Catches taps while it plays, so nothing changes mid-switch.
      pointerEvents={current ? 'auto' : 'none'}
      onLayout={(e) => setSize(e.nativeEvent.layout)}>
      {shots ? (
        <Image
          source={{ uri: shots.old }}
          style={StyleSheet.absoluteFill}
          fadeDuration={0}
          onLoad={() => markShown(shots.old)}
        />
      ) : null}
      {shots?.next ? (
        <Animated.View style={[styles.circle, circleStyle]}>
          <Animated.Image
            source={{ uri: shots.next }}
            style={[styles.picture, { width, height }, pictureStyle]}
            fadeDuration={0}
            onLoad={() => markShown(shots.next as string)}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    position: 'absolute',
    overflow: 'hidden',
  },
  picture: {
    position: 'absolute',
  },
});
