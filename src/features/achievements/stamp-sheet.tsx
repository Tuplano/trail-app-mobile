import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { getDb } from '@/db/database';
import { getHike, type Hike } from '@/db/hikes';
import { hikeTitle } from '@/features/history/hike-summary';
import { climbUnit, distanceUnit, formatClimb, toDistance } from '@/features/record/format';
import { useUnits } from '@/features/settings/settings-store';
import { useColors } from '@/theme/use-colors';

import { Stamp } from './stamp';
import {
  earnedSentence,
  leftSentence,
  stampDate,
  type StampItem,
  stampLabel,
} from './stamp-format';

/** The hike as this phone has it; null while loading or when it isn't here. */
function useLocalHike(id: string | null): Hike | null {
  const [hike, setHike] = useState<Hike | null>(null);
  useEffect(() => {
    if (!id) return;
    let current = true;
    getDb()
      .then((db) => getHike(db, id))
      .then((found) => {
        if (current) setHike(found);
      })
      .catch((error: unknown) => console.warn('Could not read the hike', error));
    return () => {
      current = false;
    };
  }, [id]);
  return hike?.id === id ? hike : null;
}

/**
 * One stamp up close, in a sheet from the bottom: large, with when you earned
 * it and the hike; or, for one not earned, what to do.
 */
export function StampSheet({ item, onClose }: { item: StampItem; onClose: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const units = useUnits();
  const hike = useLocalHike(item.hikeId);
  const earned = item.unlockedAt !== null;
  const size = Math.round(Math.min(width * 0.72, height * 0.36, 300));
  const left = leftSentence(item.kind, item.left);

  const openHike = (id: string) => {
    onClose();
    router.push({ pathname: '/hikes/[id]', params: { id } });
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.flex, { backgroundColor: colors.scrim }]} accessibilityViewIsModal>
        <Pressable
          style={styles.flex}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <View
          style={[styles.sheet, { backgroundColor: colors.sheet, borderTopColor: colors.line }]}>
          <View style={[styles.grabber, { backgroundColor: colors.line3 }]} />
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.content,
              { paddingBottom: Math.max(insets.bottom, 14) + 10 },
            ]}>
            <View style={styles.stamp}>
              <Stamp
                kind={item.kind}
                code={item.code}
                name={item.name}
                date={item.unlockedAt ? stampDate(item.unlockedAt) : null}
                trail={item.trail}
                earned={earned}
                left={item.left}
                size={size}
                paper={colors.sheet}
                label={stampLabel(item)}
              />
            </View>
            <Text variant="title" accessibilityRole="header">
              {item.name}
            </Text>
            {item.unlockedAt ? (
              <Text color="text2">{earnedSentence(item.kind, item.unlockedAt)}</Text>
            ) : (
              <>
                <Text color="text2">{item.about}</Text>
                {left ? (
                  <Text variant="small" color="muted2">
                    {left}
                  </Text>
                ) : null}
              </>
            )}
            {hike ? (
              <View style={[styles.hike, { borderColor: colors.line2 }]}>
                <Text variant="bodyStrong">{hikeTitle(hike)}</Text>
                <Text variant="small" color="muted2">
                  {toDistance(hike.distanceM, units).toFixed(1)} {distanceUnit(units)},{' '}
                  {formatClimb(hike.elevationGainM, units)} {climbUnit(units)} climbed
                </Text>
              </View>
            ) : null}
            {item.hikeId ? (
              <Button label="Open this hike" onPress={() => openHike(item.hikeId!)} />
            ) : null}
            {earned && item.trail ? (
              <Text variant="small" color="muted2">
                The line is the trail you walked.
              </Text>
            ) : null}
            <Button label="Close" variant="secondary" onPress={onClose} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginTop: 10,
    marginBottom: 4,
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  content: {
    gap: 14,
    paddingTop: 16,
    paddingHorizontal: 22,
  },
  stamp: {
    alignItems: 'center',
    marginBottom: 6,
  },
  hike: {
    gap: 2,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
});
