import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, useWindowDimensions, View } from 'react-native';

import { queryClient } from '@/api/query-client';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { MY_BADGES_KEY, useMyBadges } from '@/features/achievements/achievements-api';
import {
  levelView,
  stampCountLabel,
  stampGrid,
} from '@/features/achievements/achievements-format';
import { fourNumbers, journey } from '@/features/achievements/journey';
import { JourneyLine } from '@/features/achievements/journey-line';
import { LevelBlock } from '@/features/achievements/level-block';
import { NumbersRow } from '@/features/achievements/numbers-row';
import {
  MY_PROGRESS_KEY,
  type Track,
  useMyProgress,
  useTrackLadder,
} from '@/features/achievements/progress-api';
import {
  badgeStamp,
  sortStamps,
  type StampItem,
  unlockStamp,
} from '@/features/achievements/stamp-format';
import { StampGrid } from '@/features/achievements/stamp-grid';
import { StampSheet } from '@/features/achievements/stamp-sheet';
import { UnlockRow } from '@/features/achievements/unlock-row';
import { useUnits } from '@/features/settings/settings-store';
import { useColors } from '@/theme/use-colors';

const PAGE_PADDING = 20;

const openTrack = (code: string) =>
  router.push({ pathname: '/achievements/[track]', params: { track: code } });

/**
 * Everything you've earned and what's ahead: your level, your stamps (tap one
 * for its story), how far your walking and climbing have taken you, your
 * counts, and what you unlocked lately.
 */
export default function AchievementsScreen() {
  const colors = useColors();
  const units = useUnits();
  const { width, fontScale } = useWindowDimensions();
  const progress = useMyProgress();
  const badges = useMyBadges();
  const [open, setOpen] = useState<StampItem | null>(null);

  // The server counts a hike a little after it uploads.
  useFocusEffect(
    useCallback(() => {
      void queryClient.refetchQueries({
        queryKey: MY_PROGRESS_KEY,
        stale: true,
      });
      void queryClient.refetchQueries({ queryKey: MY_BADGES_KEY, stale: true });
    }, []),
  );

  const data = progress.data;
  const stamps = sortStamps((badges.data ?? []).map((badge) => badgeStamp(badge, units)));
  const lines = (['distance', 'climb'] as const).flatMap(
    (metric) => data?.tracks.find((track) => track.metric === metric) ?? [],
  );
  const numbers = fourNumbers(data?.tracks ?? []);

  return (
    <Screen edges={[]} contentStyle={styles.page}>
      <Text variant="title">Achievements</Text>

      {data ? (
        <LevelBlock view={levelView(data)} />
      ) : progress.isError ? (
        <Text variant="small" color="muted2">
          Your level and stamps show when you’re back online.
        </Text>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}

      {badges.data && badges.data.length > 0 ? (
        <StampGrid
          earned={stamps.earned}
          unearned={stamps.unearned}
          count={stampCountLabel(badges.data)}
          grid={stampGrid(width - PAGE_PADDING * 2, fontScale)}
          onPress={setOpen}
        />
      ) : null}

      {lines.length > 0 ? (
        <View style={styles.lines}>
          <Text variant="heading" accessibilityRole="header">
            How far you’ve come
          </Text>
          {lines.map((track) => (
            <TrackJourney key={track.code} track={track} />
          ))}
        </View>
      ) : null}

      {numbers.length > 0 ? <NumbersRow numbers={numbers} onPress={openTrack} /> : null}

      {data && data.recent.length > 0 ? (
        <View>
          <Text variant="heading" accessibilityRole="header" style={styles.recent}>
            Recently unlocked
          </Text>
          {data.recent.map((unlock) => {
            const hikeId = unlock.hikeId;
            return (
              <UnlockRow
                key={`${unlock.kind}-${unlock.code}-${unlock.step?.step ?? 0}`}
                name={unlock.name}
                item={unlockStamp(unlock, units, { badges: badges.data, tracks: data.tracks })}
                onPress={
                  hikeId
                    ? () => router.push({ pathname: '/hikes/[id]', params: { id: hikeId } })
                    : undefined
                }
              />
            );
          })}
        </View>
      ) : null}

      {open ? <StampSheet item={open} onClose={() => setOpen(null)} /> : null}
    </Screen>
  );
}

/** One track's road; the stop after the next comes with the track's ladder. */
function TrackJourney({ track }: { track: Track }) {
  const units = useUnits();
  const ladder = useTrackLadder(track.code);
  return (
    <JourneyLine
      name={track.name}
      journey={journey(track, ladder.data?.steps, units)}
      onPress={() => openTrack(track.code)}
    />
  );
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 8,
    paddingHorizontal: PAGE_PADDING,
    paddingBottom: 32,
    gap: 28,
  },
  lines: {
    gap: 16,
  },
  recent: {
    marginBottom: 8,
  },
});
