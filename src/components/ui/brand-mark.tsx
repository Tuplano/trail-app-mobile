import { StyleSheet, View } from 'react-native';

import { fonts } from '@/theme/tokens';

import { BakasLogo } from './bakas-logo';
import { Text } from './text';

/** The Bakas logo and wordmark from the sign-in screen. */
export function BrandMark() {
  return (
    <View style={styles.row}>
      <BakasLogo width={56} />
      <Text style={styles.wordmark}>Bakas</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  wordmark: {
    fontFamily: fonts.display[800],
    fontSize: 30,
    lineHeight: 38,
  },
});
