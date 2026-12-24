import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { Text } from '@/components/ui/text';
import { fonts } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { bonusXpLabel, type BadgeNews } from './badge-news';
import { Stamp } from './stamp';
import { stampDate, type StampItem, stampLabel } from './stamp-format';

/**
 * The design's celebration: the large stamp, "NEW STAMP", its name and what
 * it took, the bonus xp, then Close or View stamps. A new stop on a track
 * shows "NEW STOP" and View stops. The stamp springs in (still, for people
 * who turned animations off). Until the lists load the stamp has a mountain
 * for a trail and the words are the notification's.
 */
export function BadgeUnlockedModal({
  news,
  stamp,
  xp: bonus,
  onClose,
  onView,
}: {
  news: BadgeNews | null;
  stamp: StampItem | null;
  xp: number | undefined;
  onClose: () => void;
  onView: () => void;
}) {
  const colors = useColors();
  const xp = bonusXpLabel(bonus);
  const rank = news?.kind === 'rank';

  return (
    <Modal
      visible={news !== null}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}>
      <View style={[styles.scrim, { backgroundColor: colors.scrim }]}>
        {news && stamp ? (
          <View
            accessibilityViewIsModal
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line3 }]}>
            <Animated.View entering={ZoomIn.springify().damping(14)}>
              <Stamp
                kind={stamp.kind}
                code={stamp.code}
                name={stamp.name}
                date={stamp.unlockedAt ? stampDate(stamp.unlockedAt) : null}
                trail={stamp.trail}
                earned
                size={180}
                paper={colors.surface}
                label={stampLabel(stamp)}
              />
            </Animated.View>
            <Text style={[styles.kicker, { color: colors.muted2 }]}>
              {rank ? 'NEW STOP' : 'NEW STAMP'}
            </Text>
            <Text style={styles.name} accessibilityRole="header">
              {rank ? news.title : stamp.name}
            </Text>
            <Text style={[styles.description, { color: colors.muted }]}>
              {news.body}
            </Text>
            {xp ? (
              <View style={[styles.chip, { backgroundColor: colors.tint }]}>
                <Text style={[styles.chipText, { color: colors.accentText }]}>{xp}</Text>
              </View>
            ) : null}
            <View style={styles.buttons}>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.button,
                  {
                    borderWidth: 1,
                    borderColor: colors.line,
                    backgroundColor: pressed ? colors.line2 : 'transparent',
                  },
                ]}>
                <Text style={[styles.buttonText, { color: colors.text2 }]}>Close</Text>
              </Pressable>
              <Pressable
                onPress={onView}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.button,
                  {
                    borderWidth: 1.5,
                    borderColor: colors.accent,
                    backgroundColor: pressed ? colors.tint : 'transparent',
                  },
                ]}>
                <Text style={[styles.buttonText, styles.viewText, { color: colors.accentText }]}>
                  {rank ? 'View stops' : 'View stamps'}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  card: {
    width: '100%',
    alignItems: 'center',
    gap: 14,
    paddingTop: 32,
    paddingHorizontal: 24,
    paddingBottom: 24,
    borderRadius: 22,
    borderWidth: 1,
    boxShadow: '0 16px 40px rgba(0,0,0,0.5)',
  },
  kicker: {
    marginTop: 6,
    fontFamily: fonts.mono[500],
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.88,
  },
  name: {
    fontFamily: fonts.sans[500],
    fontSize: 26,
    lineHeight: 31,
    letterSpacing: -0.52,
    textAlign: 'center',
  },
  description: {
    fontFamily: fonts.sans[400],
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  chip: {
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  chipText: {
    fontFamily: fonts.sans[500],
    fontSize: 13,
    lineHeight: 17,
  },
  buttons: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 8,
  },
  button: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontFamily: fonts.sans[400],
    fontSize: 15,
  },
  viewText: {
    fontFamily: fonts.sans[500],
  },
});
