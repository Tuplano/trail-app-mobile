import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { type LadderStep, useTrackLadder } from '@/features/achievements/progress-api';
import {
  formatMetric,
  formatUnlockDate,
  type Metric,
  stepName,
  trackSentence,
} from '@/features/achievements/progress-format';
import { Stamp } from '@/features/achievements/stamp';
import { stampDate, stampLabel, stepStamp } from '@/features/achievements/stamp-format';
import { formatCount } from '@/features/history/hike-summary';
import { useUnits } from '@/features/settings/settings-store';
import { fonts } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

/**
 * One track's stops, down a line: the stamp of where you are, then every stop
 * by name with its number. Stops reached show when, and open the hike that
 * reached them. Past the last name the stops go on as numbers, one past where
 * you are.
 */
export default function TrackLadderScreen() {
  const colors = useColors();
  const units = useUnits();
  const { track: code } = useLocalSearchParams<{ track: string }>();
  const ladder = useTrackLadder(code);

  if (!ladder.data) {
    return (
      <Screen edges={[]} contentStyle={styles.page}>
        {ladder.isError ? (
          <Text variant="small" color="muted2">
            This track shows when you’re back online.
          </Text>
        ) : (
          <ActivityIndicator color={colors.accent} />
        )}
      </Screen>
    );
  }

  const { track, steps } = ladder.data;
  const reached = track.current?.step ?? 0;
  // Where you are; before the first stop, the one ahead of you.
  const hero = stepStamp(
    track,
    steps.find((s) => s.step === reached) ?? steps.find((s) => s.step === 1) ?? track.next,
    units,
  );
  const gap = gapAfterNames(steps, track.namedSteps);
  const last = steps.find((s) => s.step === track.namedSteps);

  return (
    <Screen edges={[]} contentStyle={styles.page}>
      <View style={styles.hero}>
        <Stamp
          kind={hero.kind}
          code={hero.code}
          name={hero.name}
          date={hero.unlockedAt ? stampDate(hero.unlockedAt) : null}
          trail={hero.trail}
          earned={hero.unlockedAt !== null}
          left={hero.left}
          size={180}
          label={stampLabel(hero)}
        />
        <Text variant="title" accessibilityRole="header">
          {track.name}
        </Text>
        <Text variant="small" color="muted" style={styles.center}>
          {track.description}
        </Text>
        <Text style={[styles.value, { color: colors.text2 }]}>
          {formatMetric(track.metric, track.value, units)}
        </Text>
        <Text variant="small" color="muted2" style={styles.center}>
          {trackSentence(track, units)}
        </Text>
      </View>

      <View>
        {steps.map((step, i) => (
          <StopRow
            key={step.step}
            step={step}
            metric={track.metric}
            reached={step.step <= reached}
            next={step.step === reached + 1}
            first={i === 0}
            last={i === steps.length - 1}
          />
        ))}
      </View>

      {gap > 0 && last ? (
        <Text variant="small" color="muted2" style={styles.center}>
          After {stepName(track.metric, last, units)}, there’s a stop every{' '}
          {formatMetric(track.metric, gap, units)}. There’s no end.
        </Text>
      ) : null}
    </Screen>
  );
}

/**
 * How far apart the stops past the last name are. The ladder only reaches
 * that far once you're near it, so this is 0 until then.
 */
function gapAfterNames(steps: readonly LadderStep[], named: number): number {
  const last = steps.find((s) => s.step === named);
  const after = steps.find((s) => s.step === named + 1);
  return last && after ? after.threshold - last.threshold : 0;
}

function StopRow({
  step,
  metric,
  reached,
  next,
  first,
  last,
}: {
  step: LadderStep;
  metric: Metric;
  reached: boolean;
  next: boolean;
  first: boolean;
  last: boolean;
}) {
  const colors = useColors();
  const units = useUnits();
  const hikeId = step.hikeId;
  const open = hikeId
    ? () => router.push({ pathname: '/hikes/[id]', params: { id: hikeId } })
    : undefined;
  const name = stepName(metric, step, units);
  const amount = step.title ? formatMetric(metric, step.threshold, units) : null;
  const when = step.unlockedAt ? `Reached ${formatUnlockDate(step.unlockedAt)}` : null;
  const xp = step.xp > 0 ? `+${formatCount(step.xp)} XP` : null;

  return (
    <Pressable
      onPress={open}
      disabled={!open}
      accessibilityRole={open ? 'button' : undefined}
      accessibilityLabel={[name, amount, when ?? (next ? 'next' : 'not reached')]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint={open ? 'Opens the hike' : undefined}
      style={({ pressed }) => [styles.stop, pressed && { backgroundColor: colors.hover }]}>
      <View style={styles.rail}>
        {/* The line down to this stop, and on to the one below. */}
        <View
          style={[
            styles.line,
            styles.above,
            !first && { backgroundColor: reached ? colors.accent : colors.line },
          ]}
        />
        <View
          style={[
            styles.line,
            styles.below,
            !last && { backgroundColor: reached ? colors.accent : colors.line },
          ]}
        />
        <View
          style={[
            styles.dot,
            {
              backgroundColor: reached ? colors.accent : colors.bg,
              borderColor: reached || next ? colors.accent : colors.line3,
            },
          ]}
        />
      </View>
      <View style={styles.body}>
        <View style={styles.top}>
          <Text variant="bodyStrong" color={reached || next ? 'text' : 'muted2'} style={styles.name}>
            {name}
          </Text>
          {amount ? <Text style={[styles.mono, { color: colors.muted2 }]}>{amount}</Text> : null}
        </View>
        {when || xp || next ? (
          <Text variant="label" color="muted2">
            {[when ?? (next ? 'Next' : null), xp].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const DOT = 15;
const DOT_TOP = 16;

const styles = StyleSheet.create({
  page: {
    paddingTop: 16,
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 22,
  },
  hero: {
    alignItems: 'center',
    gap: 6,
  },
  center: {
    textAlign: 'center',
  },
  value: {
    marginTop: 8,
    fontFamily: fonts.mono[400],
    fontSize: 16,
    lineHeight: 22,
  },
  stop: {
    flexDirection: 'row',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 4,
    borderRadius: 10,
  },
  rail: {
    width: DOT,
    alignItems: 'center',
  },
  line: {
    position: 'absolute',
    width: 4,
  },
  above: {
    top: 0,
    height: DOT_TOP,
  },
  below: {
    top: DOT_TOP,
    bottom: 0,
  },
  dot: {
    marginTop: DOT_TOP - DOT / 2,
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    borderWidth: 2.5,
  },
  body: {
    flex: 1,
    gap: 2,
    paddingTop: 6,
    paddingBottom: 12,
  },
  top: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: 8,
  },
  name: {
    flexShrink: 1,
  },
  mono: {
    fontFamily: fonts.mono[400],
    fontSize: 12,
    lineHeight: 16,
  },
});
