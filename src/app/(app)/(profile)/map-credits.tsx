import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { FormError } from '@/components/ui/form-error';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { DATA_CREDITS } from '@/config/credits';
import { radius } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

/** Who the maps, mountain names and heights come from, from Settings. Not in the design. */
export default function MapCreditsScreen() {
  const colors = useColors();
  const [error, setError] = useState<string | null>(null);

  const open = (url: string) => {
    setError(null);
    Linking.openURL(url).catch(() => setError(`Couldn't open the page. Its address is ${url}`));
  };

  return (
    <Screen edges={[]} contentStyle={styles.page}>
      <Text variant="title">Map and data credits</Text>
      <FormError message={error} />
      {DATA_CREDITS.map((group) => (
        <View
          key={group.title}
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line2 }]}>
          <Text variant="subheading">{group.title}</Text>
          <Text variant="small" color="muted">
            {group.text}
          </Text>
          <View>
            {group.links.map((link) => (
              <Text
                key={link.url}
                variant="small"
                color="accentHi"
                accessibilityRole="link"
                suppressHighlighting
                onPress={() => open(link.url)}
                style={styles.link}>
                {link.label}
              </Text>
            ))}
          </View>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 4,
    paddingHorizontal: 18,
    paddingBottom: 28,
    gap: 18,
  },
  card: {
    borderRadius: radius.card,
    borderWidth: 1,
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 6,
    gap: 6,
  },
  // Padding makes each link tall enough for a finger.
  link: {
    paddingVertical: 12,
  },
});
