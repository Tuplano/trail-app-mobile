import { useState } from 'react';
import { Alert, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Path, Timer, TrendUp } from '@/components/ui/icons';
import { Text } from '@/components/ui/text';
import { MAX_TITLE_LENGTH } from '@/db/hike-edits';
import { formatHikeDuration } from '@/features/history/hike-summary';
import { useUnits } from '@/features/settings/settings-store';
import type { HikeStats } from '@/tracking/hike-stats';
import type { FinishedRide, RideChoice } from '@/tracking/recorder-store';
import { fonts, radius } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { climbUnit, distanceUnit, formatClimb, formatDistance } from './format';
import { RideBox } from './ride-box';

type FinishPanelProps = {
  /** What the name field starts with, e.g. "Afternoon hike". */
  defaultTitle: string;
  /** The numbers to show: without the ride once that is chosen. */
  stats: HikeStats;
  /** The ride found in the hike, if any, and what the hiker chose to do with it. */
  ride: FinishedRide | null;
  rideChoice: RideChoice | null;
  onChooseRide: (choice: RideChoice) => void;
  /** False while offline: the note then says the upload waits for signal. */
  online: boolean;
  saving: boolean;
  error: string | null;
  onSave: (title: string) => void;
  onDiscard: () => void;
};

/**
 * Shown after Finish, as in the design: name the hike, check its numbers,
 * then save it (it uploads) or discard it (it's deleted, after an
 * "are you sure").
 */
export function FinishPanel({
  defaultTitle,
  stats,
  ride,
  rideChoice,
  onChooseRide,
  online,
  saving,
  error,
  onSave,
  onDiscard,
}: FinishPanelProps) {
  const colors = useColors();
  // Until something is typed it follows the default, which can change with the
  // start time when a ride is left out ("Morning hike" → "Afternoon hike").
  const [typed, setTyped] = useState<string | null>(null);
  const title = typed ?? defaultTitle;
  const units = useUnits();

  // There is no way back from Discard, and it sits right next to Save.
  const confirmDiscard = () => {
    const message = "The hike and its route are deleted and can't be brought back.";
    Alert.alert('Discard this hike?', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onDiscard },
    ]);
  };

  return (
    <View style={styles.panel}>
      <Text style={[styles.kicker, { color: colors.muted2 }]}>HIKE FINISHED</Text>
      <TextInput
        value={title}
        onChangeText={setTyped}
        accessibilityLabel="Hike name"
        placeholder={defaultTitle}
        placeholderTextColor={colors.faint}
        selectionColor={colors.accent}
        returnKeyType="done"
        maxLength={MAX_TITLE_LENGTH}
        style={[
          styles.input,
          { borderColor: colors.line, backgroundColor: colors.surface, color: colors.text },
        ]}
      />
      <View style={styles.stats}>
        <Stat icon={Path} value={`${formatDistance(stats.distanceM, units)} ${distanceUnit(units)}`} />
        <Stat icon={Timer} value={formatHikeDuration(stats.movingTimeS)} />
        <Stat
          icon={TrendUp}
          value={`${formatClimb(stats.elevationGainM, units)} ${climbUnit(units)}`}
        />
      </View>
      {ride && (
        <RideBox ride={ride} choice={rideChoice} disabled={saving} onChoose={onChooseRide} />
      )}
      <Text variant="small" color="muted2">
        {online
          ? 'Saved on this phone first, then uploaded.'
          : 'No signal. Saved on this phone; it uploads by itself once you are back online.'}
      </Text>
      <FormError message={error} />
      <View style={styles.actions}>
        <Button
          label="Discard"
          variant="secondary"
          onPress={confirmDiscard}
          disabled={saving}
          style={styles.discard}
        />
        <Button
          label="Save hike"
          onPress={() => onSave(title)}
          loading={saving}
          style={styles.save}
        />
      </View>
    </View>
  );
}

function Stat({ icon: Icon, value }: { icon: typeof Path; value: string }) {
  const colors = useColors();
  return (
    <View style={styles.stat}>
      <Icon size={15} color={colors.accentHi} />
      <Text variant="small" color="text2" style={styles.statValue}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: 14,
  },
  kicker: {
    fontFamily: fonts.mono[500],
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: 0.88,
  },
  input: {
    height: 48,
    paddingHorizontal: 14,
    borderRadius: radius.input,
    borderWidth: 1,
    fontFamily: fonts.sans[500],
    fontSize: 17,
  },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 18,
  },
  stat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statValue: {
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
  },
  // The design's 1 : 2 split between Discard and Save.
  discard: {
    flex: 1,
  },
  save: {
    flex: 2,
  },
});
