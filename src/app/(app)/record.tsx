import { router } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { type Edge, SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { MapTrifold, Pause, Play, Stop } from '@/components/ui/icons';
import { Text } from '@/components/ui/text';
import { hikeTitle } from '@/features/history/hike-summary';
import { NotificationsCard } from '@/features/notifications/notifications-card';
import { useNotificationAccess } from '@/features/notifications/use-notification-access';
import { BatteryCard } from '@/features/record/battery-card';
import { FinishPanel } from '@/features/record/finish-panel';
import { formatClock } from '@/features/record/format';
import { isGoodGps } from '@/features/record/gps-fix';
import { LiveTrackMap } from '@/features/record/live-track-map';
import { LocationAccessCard } from '@/features/record/location-access-card';
import { RecordMap } from '@/features/record/record-map';
import { recordNote } from '@/features/record/record-note';
import { RecordStatsList, RecordStatsRow } from '@/features/record/record-stats';
import { RecorderStatusLine } from '@/features/record/recorder-status';
import { useBatteryOptimization } from '@/features/record/use-battery-optimization';
import { useHere } from '@/features/record/use-here';
import { useLocationAccess } from '@/features/record/use-location-access';
import { useMapSwitch } from '@/features/record/use-map-switch';
import { useNow } from '@/features/record/use-now';
import { VehicleCard } from '@/features/record/vehicle-card';
import { useSyncStatusStore } from '@/sync/sync-status-store';
import { useLiveTrackStore } from '@/tracking/live-track-store';
import { LocationPermissionError } from '@/tracking/location-permission';
import { useRecorderStore } from '@/tracking/recorder-store';
import { fonts } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

/** How far the bottom panel reaches up over the map, as in the design. */
const SHEET_OVERLAP = 18;

/**
 * On iPhone the tab bar floats over the page, and only scrolling pages are
 * moved clear of it. This one doesn't scroll, so it keeps out of the way
 * itself, or the bar covers the Start button. Android already ends every tab
 * page above the bar.
 */
const TAB_BAR_EDGES: Edge[] = Platform.OS === 'ios' ? ['bottom'] : [];

/**
 * The recorder, laid out as in the design. Two layouts the hiker can switch
 * between: the map (flat or in 3D) with the numbers in a panel below, or
 * big numbers with a small map. After Finish, the panel asks for a name and
 * whether to save or discard the hike.
 */
export default function RecordScreen() {
  const colors = useColors();
  const status = useRecorderStore((s) => s.status);
  const saving = useRecorderStore((s) => s.saving);
  const startedAt = useRecorderStore((s) => s.startedAt);
  const endedAt = useRecorderStore((s) => s.endedAt);
  const restored = useRecorderStore((s) => s.restored);
  const ride = useRecorderStore((s) => s.ride);
  const rideChoice = useRecorderStore((s) => s.rideChoice);
  const liveStats = useLiveTrackStore((s) => s.stats);
  const livePath = useLiveTrackStore((s) => s.path);
  const inVehicle = useLiveTrackStore((s) => s.ride.showing);
  const accuracyM = useLiveTrackStore((s) => s.accuracyM);
  const online = useSyncStatusStore((s) => s.online);
  const location = useLocationAccess();
  const batteryOptimized = useBatteryOptimization();
  const [batteryDismissed, setBatteryDismissed] = useState(false);
  const notifications = useNotificationAccess();
  const [notificationsDismissed, setNotificationsDismissed] = useState(false);
  const [layout, setLayout] = useState<'map' | 'stats'>('map');
  const [error, setError] = useState<string | null>(null);
  const { start, pause, resume, finish, chooseRide, save, discard } = useRecorderStore.getState();

  // With "Leave it out" chosen, the map and numbers show the hike as Save
  // will leave it. Nothing is deleted yet, so it can be switched back.
  const trimmed = ride?.kind === 'trim' && rideChoice === 'leave-out' ? ride.trimmed : null;
  const { stats, path } = trimmed ?? { stats: liveStats, path: livePath };
  const shownStart = trimmed?.startedAt ?? startedAt;
  const shownEnd = trimmed?.endedAt ?? endedAt;

  // Elapsed time includes pauses, like a stopwatch started at the trailhead.
  const now = useNow(status === 'recording' || status === 'paused');
  const elapsedS = shownStart ? ((shownEnd ?? now) - shownStart) / 1000 : 0;

  const run = (action: () => Promise<void>, after?: () => void) => () => {
    setError(null);
    action()
      .then(after)
      .catch((e: unknown) => {
        if (e instanceof LocationPermissionError) {
          // Access changed since the last check: show the card for the new state.
          location.refresh();
          return;
        }
        console.warn('Recorder change failed', e);
        setError("Couldn't save that change. Please try again.");
      });
  };

  const saveHike = async (title: string) => {
    if ((await save(title)) === 'ride-kept') {
      Alert.alert(
        'Saved with the ride',
        "This hike was already queued for upload, so the ride couldn't be left out.",
      );
    }
  };

  const finished = status === 'finished';
  // Starting or resuming needs full location access. Until then, the card
  // takes the place of the Start/Resume button and walks through each step.
  const { access } = location;
  const canGo = access === 'ready';
  const maps = useMapSwitch({ shown: layout === 'map', allow3D: !finished, online });
  // Before Start and while recording the map shows where the hiker is and
  // follows them; once finished it frames the whole track.
  const here = useHere(!finished, { standing: status === 'idle', recheck: access });
  const hereAccuracyM = here?.accuracyM ?? null;
  const note = recordNote({
    os: Platform.OS,
    status,
    restored,
    waitingForGps: canGo && !isGoodGps(hereAccuracyM),
  });
  // Recording has its own fixes. Paused, no GPS is being saved.
  const chipAccuracyM =
    status === 'recording' ? accuracyM : status === 'idle' ? hereAccuracyM : null;
  const missingAccess =
    (status === 'idle' || status === 'paused') && access !== null && access !== 'ready'
      ? access
      : null;
  // Battery advice is optional, so it never blocks Start. It waits until
  // location is sorted, so only one card shows at a time.
  const showBatteryCard =
    status === 'idle' && canGo && batteryOptimized === true && !batteryDismissed;
  // Then, also optional, notifications for badges and levels. Battery comes
  // first (it decides whether hikes record well; this is only news), so this
  // waits until the battery check is known rather than flash before it.
  const showNotificationsCard =
    status === 'idle' &&
    canGo &&
    batteryOptimized !== null &&
    !showBatteryCard &&
    notifications.access === 'ask' &&
    !notificationsDismissed;
  const showVehicleCard = status === 'recording' && inVehicle;
  // What the panel can scroll; the main button stays out of it. With none of
  // these (stats view, nothing to say) there's no scroll view at all, or the
  // panel's gap would leave an empty space above the button.
  const hasDetails =
    layout === 'map' ||
    !!note ||
    showVehicleCard ||
    !!missingAccess ||
    showBatteryCard ||
    showNotificationsCard ||
    !!error;

  return (
    // The outer one leaves room for the tab bar, in the panel's color so the
    // panel seems to run on behind the bar.
    <SafeAreaView edges={TAB_BAR_EDGES} style={[styles.flex, { backgroundColor: colors.sheet }]}>
      <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: colors.bg }]}>
        {/* Keeps the hike name field above the keyboard after Finish. */}
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          // Not while searching on the map: that is at the top already, and
          // the panel would squash the map.
          enabled={finished}>
          {layout === 'map' ? (
            <RecordMap
              maps={maps}
              path={path}
              live={!finished}
              recording={status === 'recording'}
              here={here}
              accuracyM={chipAccuracyM}
              offline={online === false}
              bottomInset={SHEET_OVERLAP}
              onShowStats={() => setLayout('stats')}
            />
          ) : (
            // Scrolls only when a tall card in the panel leaves too little
            // room, or the numbers would run under it.
            <ScrollView
              style={styles.flex}
              contentContainerStyle={styles.statsPage}
              contentInsetAdjustmentBehavior="never"
              alwaysBounceVertical={false}>
              <View style={[styles.statusRow, styles.toggleRow]}>
                <RecorderStatusLine status={status} />
                <Pressable
                  onPress={() => setLayout('map')}
                  accessibilityRole="button"
                  hitSlop={4}
                  style={({ pressed }) => [
                    styles.mapToggle,
                    {
                      borderColor: colors.line,
                      backgroundColor: pressed ? colors.hover : 'transparent',
                    },
                  ]}>
                  <MapTrifold size={16} color={colors.accentHi} />
                  <Text variant="label">Map view</Text>
                </Pressable>
              </View>
              <View style={styles.clockBlock}>
                <Text variant="label" color="muted2" style={styles.caps}>
                  TIME
                </Text>
                <Text style={styles.hugeClock}>{formatClock(elapsedS)}</Text>
              </View>
              <RecordStatsList stats={stats} />
              <LiveTrackMap
                path={path}
                live={!finished}
                recording={status === 'recording'}
                here={here}
                style={styles.miniMap}
              />
            </ScrollView>
          )}

          {/*
            The panel at the bottom, overlapping the map's lower edge. With
            large text or a card on a small phone it shrinks to the screen and
            its contents scroll, while the main button stays put. When it all
            fits, nothing scrolls.
          */}
          <View
            style={[
              styles.sheet,
              !finished && styles.sheetPadding,
              { backgroundColor: colors.sheet, borderTopColor: colors.line },
            ]}>
            {finished ? (
              // Padded inside, so the Save button's glow isn't cut off.
              <ScrollView
                style={styles.scroll}
                contentContainerStyle={styles.sheetPadding}
                contentInsetAdjustmentBehavior="never"
                alwaysBounceVertical={false}
                keyboardShouldPersistTaps="handled">
                <FinishPanel
                  // A new hike gets a fresh panel (and name field).
                  key={startedAt ?? 'none'}
                  defaultTitle={hikeTitle({ title: null, startedAt: shownStart ?? now })}
                  stats={stats}
                  ride={ride}
                  rideChoice={rideChoice}
                  onChooseRide={chooseRide}
                  online={online !== false}
                  saving={saving}
                  error={error}
                  onSave={(title) => run(() => saveHike(title), () => router.navigate('/'))()}
                  onDiscard={run(discard)}
                />
              </ScrollView>
            ) : (
              <>
                {hasDetails && (
                  <ScrollView
                    style={[styles.scroll, styles.details]}
                    contentContainerStyle={styles.detailsContent}
                    // The screen already keeps clear of the tab bar.
                    contentInsetAdjustmentBehavior="never"
                    alwaysBounceVertical={false}>
                    {layout === 'map' && (
                      <>
                        <View style={styles.statusRow}>
                          <RecorderStatusLine status={status} />
                          {status !== 'idle' && (
                            <Text style={[styles.points, { color: colors.muted3 }]}>
                              {stats.pointCount} pts
                            </Text>
                          )}
                        </View>
                        <Text style={styles.clock}>{formatClock(elapsedS)}</Text>
                        <RecordStatsRow stats={stats} />
                      </>
                    )}
                    {showVehicleCard && (
                      <VehicleCard
                        saving={saving}
                        onFinish={run(finish)}
                        onKeep={useLiveTrackStore.getState().dismissRide}
                      />
                    )}
                    {note && (
                      <Text variant="small" color="muted">
                        {note}
                      </Text>
                    )}
                    {missingAccess && (
                      <LocationAccessCard
                        access={missingAccess}
                        fixing={location.fixing}
                        onFix={location.fix}
                      />
                    )}
                    {showBatteryCard && <BatteryCard onDismiss={() => setBatteryDismissed(true)} />}
                    {showNotificationsCard && (
                      <NotificationsCard
                        asking={notifications.asking}
                        onAllow={notifications.ask}
                        onDismiss={() => setNotificationsDismissed(true)}
                      />
                    )}
                    <FormError message={error} />
                  </ScrollView>
                )}
                {status === 'idle' && !missingAccess && (
                  <Button
                    label="Start hike"
                    icon={<Play size={18} weight="fill" color={colors.onAccent} />}
                    onPress={run(start)}
                    loading={saving}
                    disabled={!canGo}
                    style={styles.bigButton}
                  />
                )}
                {status === 'recording' && (
                  <Button
                    label="Pause"
                    icon={<Pause size={18} weight="fill" color={colors.onAccent} />}
                    onPress={run(pause)}
                    disabled={saving}
                    style={styles.bigButton}
                  />
                )}
                {status === 'paused' && (
                  <View style={styles.pair}>
                    {!missingAccess && (
                      <Button
                        label="Resume"
                        icon={<Play size={16} weight="fill" color={colors.onAccent} />}
                        onPress={run(resume)}
                        disabled={saving || !canGo}
                        style={[styles.bigButton, styles.half]}
                      />
                    )}
                    <Button
                      label="Finish"
                      variant="secondary"
                      icon={<Stop size={16} weight="fill" color={colors.text} />}
                      onPress={run(finish)}
                      loading={saving}
                      style={[styles.bigButton, styles.half]}
                    />
                  </View>
                )}
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  miniMap: {
    flex: 1,
    minHeight: 90,
  },
  statsPage: {
    // Fills the page when everything fits, so the mini map takes what's left.
    flexGrow: 1,
    gap: 14,
    paddingTop: 8,
    paddingHorizontal: 22,
    paddingBottom: 34,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  // Room for the toggle's hitSlop, which Android cuts off at the row's edge,
  // without moving anything.
  toggleRow: {
    paddingVertical: 4,
    marginVertical: -4,
  },
  mapToggle: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 17,
    borderWidth: 1,
  },
  clockBlock: {
    gap: 6,
  },
  caps: {
    fontSize: 11,
    letterSpacing: 0.66,
  },
  hugeClock: {
    fontFamily: fonts.sans[500],
    fontSize: 76,
    lineHeight: 76,
    letterSpacing: -3,
    fontVariant: ['tabular-nums'],
  },
  sheet: {
    marginTop: -SHEET_OVERLAP,
    flexShrink: 1,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
  },
  sheetPadding: {
    gap: 16,
    paddingTop: 18,
    paddingHorizontal: 22,
    paddingBottom: 22,
  },
  // A ScrollView grows to fill by default; this one only takes what it needs.
  scroll: {
    flexGrow: 0,
  },
  // Reaches into the sheet's sides and the gap above the button (and is padded
  // back), so it doesn't cut off the glow of the buttons on its cards.
  details: {
    marginHorizontal: -22,
    marginBottom: -16,
  },
  detailsContent: {
    gap: 16,
    paddingHorizontal: 22,
    paddingBottom: 16,
  },
  points: {
    fontFamily: fonts.mono[400],
    fontSize: 12,
  },
  clock: {
    fontFamily: fonts.sans[500],
    fontSize: 52,
    lineHeight: 54,
    letterSpacing: -1.5,
    fontVariant: ['tabular-nums'],
  },
  bigButton: {
    height: 58,
    borderRadius: 29,
  },
  pair: {
    flexDirection: 'row',
    gap: 12,
  },
  half: {
    flex: 1,
  },
});
