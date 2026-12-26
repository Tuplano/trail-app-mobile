import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { ArrowClockwise, Pause, Play } from '@/components/ui/icons';
import { Slider } from '@/components/ui/slider';
import { Text } from '@/components/ui/text';
import { type Credit, MAP_CREDITS, TERRAIN_CREDIT } from '@/config/replay-map';
import { useUnits } from '@/features/settings/settings-store';
import { fonts } from '@/theme/tokens';

import type { PlayClock } from './play-clock';
import { replayPalette as colors } from './replay-colors';
import { type ReplayNumber, replayNumbers } from './replay-numbers';
import { momentAt, type Replay } from './timeline';
import { useProgress } from './use-play-clock';

/** How often the numbers and the bar move. */
const STEP_MS = 100;

/** The panel's height without the phone's own bottom edge, so the map knows what is covered. */
export const CONTROLS_HEIGHT = 176;

/**
 * The replay's lower edge: who made the map, the hike's numbers so far, play
 * or pause, and a bar to drag to any moment.
 */
export function ReplayControls({
  replay,
  clock,
  ready,
  mountains,
  bottomInset,
  onPlay,
  onPause,
  onSeek,
}: {
  replay: Replay;
  clock: PlayClock;
  /** False while the map loads: there is nothing to play yet. */
  ready: boolean;
  /** Whether the 3D map is showing, whose heights have a credit of their own. */
  mountains: boolean;
  bottomInset: number;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (at: number) => void;
}) {
  const units = useUnits();
  const progress = useProgress(clock, STEP_MS);
  const numbers = replayNumbers(momentAt(replay, progress), units);
  const ended = !clock.playing && progress >= 1;
  const [Icon, label] = clock.playing
    ? [Pause, 'Pause']
    : ended
      ? [ArrowClockwise, 'Play again']
      : [Play, 'Play'];

  return (
    <View
      style={[
        styles.panel,
        {
          paddingBottom: 14 + bottomInset,
          experimental_backgroundImage: `linear-gradient(transparent, ${colors.bg} 42%)`,
        },
      ]}>
      <Credits credits={mountains ? [...MAP_CREDITS, TERRAIN_CREDIT] : MAP_CREDITS} />
      <NumbersRow numbers={numbers} />
      <View style={styles.row}>
        <Pressable
          onPress={clock.playing ? onPause : onPlay}
          disabled={!ready}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled: !ready }}
          hitSlop={6}
          style={({ pressed }) => [
            styles.play,
            { backgroundColor: pressed ? colors.accentPressed : colors.accent },
            !ready && styles.waiting,
          ]}>
          <Icon size={22} weight="fill" color={colors.onAccent} />
        </Pressable>
        <View style={styles.bar}>
          <Slider
            value={Math.round(progress * 1000) / 10}
            min={0}
            max={100}
            step={5}
            onChange={(value) => onSeek(value / 100)}
            disabled={!ready}
            accessibilityLabel="Replay position"
            // In tens, so a screen reader resting on it isn't kept talking.
            valueText={`${Math.round(progress * 10) * 10} percent`}
            palette={colors}
          />
        </View>
      </View>
    </View>
  );
}

/**
 * The hike's numbers side by side. Read when touched. Not a live region: in a
 * replay it changes ten times a second.
 */
export function NumbersRow({ numbers }: { numbers: readonly ReplayNumber[] }) {
  return (
    <View
      accessible={numbers.length > 0}
      accessibilityLabel={numbers.map((n) => n.spoken).join(', ')}
      style={styles.numbers}>
      {numbers.map((n) => (
        <View key={n.key} style={styles.number}>
          <Text
            style={[styles.value, { color: colors.text }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.3}>
            {n.value}
          </Text>
          <Text
            variant="label"
            style={{ color: colors.muted }}
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}>
            {n.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Who the map comes from. Each opens in the phone's browser. */
export function Credits({ credits }: { credits: readonly Credit[] }) {
  return (
    <Text style={[styles.credits, { color: colors.muted }]} maxFontSizeMultiplier={1.2}>
      {credits.map((credit, i) => (
        <Text
          key={credit.url}
          style={[styles.credits, { color: colors.muted }]}
          accessibilityRole="link"
          onPress={() => void Linking.openURL(credit.url).catch(() => {})}>
          {i > 0 ? ` · ${credit.label}` : credit.label}
        </Text>
      ))}
    </Text>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: 12,
    paddingTop: 36, // the fade, before anything to read
    paddingHorizontal: 18,
  },
  credits: {
    fontFamily: fonts.sans[400],
    fontSize: 10,
    lineHeight: 14,
  },
  numbers: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 44,
  },
  number: {
    flexShrink: 1,
  },
  value: {
    fontFamily: fonts.mono[500],
    fontSize: 21,
    lineHeight: 27,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  play: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waiting: {
    opacity: 0.5,
  },
  bar: {
    flex: 1,
  },
});
