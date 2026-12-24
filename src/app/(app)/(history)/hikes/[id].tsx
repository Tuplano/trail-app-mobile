import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Trash } from '@/components/ui/icons';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { HikeRewards } from '@/features/achievements/hike-rewards';
import { DeleteHikeButton } from '@/features/history/delete-hike-button';
import { EditHikeButton } from '@/features/history/edit-hike-button';
import { ElevationChart } from '@/features/history/elevation-chart';
import { HikeStatsGrid } from '@/features/history/hike-stats-grid';
import { ExportGpxButton } from '@/features/gpx/export-button';
import { formatHikeDate, hikeTitle, statsNote } from '@/features/history/hike-summary';
import { useHikeDetail } from '@/features/history/use-hikes';
import { confirmDeletePost } from '@/features/posts/delete-post';
import { ShareButton } from '@/features/posts/share-button';
import { LiveTrackMap } from '@/features/record/live-track-map';
import { PlayPill } from '@/features/replay/play-pill';
import { hasRoute } from '@/features/replay/route-pieces';
import { useColors } from '@/theme/use-colors';

/**
 * One finished hike: its route, stats and elevation, read from the phone,
 * a replay of it (tap the map), and buttons to share it to the feed, export
 * it as a GPX file, edit its name and who can see it, and delete its post or
 * all of it. Its numbers are the server's final ones once sync has saved them
 * (see sync/server-stats).
 */
export default function HikeDetailScreen() {
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const detail = useHikeDetail(id);
  const [deleted, setDeleted] = useState(false);

  // Back to History, which this screen may have been opened without (from
  // Achievements). Only while in view: if the hiker went to another tab
  // meanwhile, it happens when they come back.
  useFocusEffect(
    useCallback(() => {
      if (deleted) router.dismissTo('/');
    }, [deleted]),
  );

  if (detail.state !== 'ready') {
    return (
      <Screen edges={[]} contentStyle={styles.page}>
        {detail.state === 'loading' ? (
          <ActivityIndicator color={colors.accent} />
        ) : (
          <View style={styles.titleBlock}>
            <Text variant="heading">
              {detail.state === 'missing' ? 'Hike not found' : "Couldn't open this hike"}
            </Text>
            <Text color="muted">
              {detail.state === 'missing'
                ? "It's no longer on this phone."
                : 'Go back and try again.'}
            </Text>
          </View>
        )}
      </Screen>
    );
  }

  const { hike, path, shared, postOnServer } = detail;

  return (
    // The header (with the back button) already sits under the status bar,
    // so no top edge; the tab bar pads the bottom.
    <Screen edges={[]} contentStyle={styles.page}>
      <View style={styles.titleBlock}>
        <Text variant="title" style={styles.title}>
          {hikeTitle(hike)}
        </Text>
        <Text variant="small" color="muted2">
          {formatHikeDate(hike.startedAt)}
        </Text>
      </View>

      {/* A still picture of the route: on a scrolling page, a drag should scroll. */}
      <View>
        <LiveTrackMap path={path} live={false} style={styles.map} gestures={false} />
        {hasRoute([path]) && (
          <Pressable
            onPress={() =>
              router.push({ pathname: '/replay/[hikeId]', params: { hikeId: hike.id } })
            }
            accessibilityRole="button"
            accessibilityLabel={`Play hike: ${hikeTitle(hike)}`}
            style={styles.playArea}>
            {({ pressed }) => <PlayPill pressed={pressed} />}
          </Pressable>
        )}
      </View>

      {/* Whose numbers these are: the phone's estimate until the server's arrive. */}
      <Text variant="label" color="muted2" style={styles.note}>
        {statsNote(hike)}
      </Text>

      <HikeStatsGrid hike={hike} />
      <ElevationChart path={path} />
      {/* Its xp and what it unlocked, once the server has counted it. */}
      <HikeRewards hikeId={hike.id} uploaded={hike.syncStatus === 'synced'} />
      {/* As in the design: Share takes two thirds of the row, GPX the rest. */}
      <View style={styles.actions}>
        <ShareButton
          shared={shared}
          style={styles.share}
          onPress={() =>
            shared
              ? router.navigate('/feed')
              : router.push({
                  pathname: '/new-post/[hikeId]',
                  params: { hikeId: hike.id },
                })
          }
        />
        <ExportGpxButton hike={hike} style={styles.gpx} />
      </View>
      {/* Not in the design, which has no way to edit a hike or delete anything:
          the app's own buttons, the red ones like Delete account's. */}
      {hike.status === 'finished' && (
        <>
          <EditHikeButton key={`edit-${hike.id}`} hike={hike} shared={shared} />
          {shared && (
            <Button
              label="Delete post"
              variant="danger"
              icon={<Trash size={18} color={colors.err} />}
              onPress={() =>
                void confirmDeletePost(
                  { hikeId: hike.id },
                  { onServer: postOnServer, visibility: hike.visibility },
                )
              }
            />
          )}
          <DeleteHikeButton
            key={hike.id}
            hike={hike}
            shared={shared}
            postOnServer={postOnServer}
            onDeleted={() => setDeleted(true)}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 16,
    paddingHorizontal: 18,
    paddingBottom: 28,
    gap: 18,
  },
  titleBlock: {
    gap: 4,
  },
  title: {
    fontSize: 26,
    lineHeight: 30,
  },
  map: {
    flex: 0,
    height: 210,
  },
  playArea: {
    ...StyleSheet.absoluteFill,
    bottom: 36, // the map's own strip: its credits must stay tappable
    alignItems: 'flex-end',
    padding: 10,
  },
  note: {
    paddingHorizontal: 8, // the design indents it a little from the stat boxes
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  share: {
    flex: 2,
  },
  gpx: {
    flex: 1,
  },
});
