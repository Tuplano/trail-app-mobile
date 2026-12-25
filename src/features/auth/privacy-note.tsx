import { useState } from 'react';
import { Linking, StyleSheet } from 'react-native';

import { Text } from '@/components/ui/text';
import { PRIVACY_POLICY_URL } from '@/config/links';

/**
 * The line under the buttons that can create an account: the minimum age and
 * a link to the privacy policy. Sign in needs it too, because "Continue with
 * Google" makes an account for someone new.
 */
export function PrivacyNote({ start }: { start: string }) {
  const [failed, setFailed] = useState(false);

  const open = () => {
    setFailed(false);
    Linking.openURL(PRIVACY_POLICY_URL).catch(() => setFailed(true));
  };

  return (
    <Text variant="small" color="muted2" style={styles.note}>
      {start} you confirm you are 13 or older and have read the{' '}
      <Text
        variant="small"
        color="accentHi"
        accessibilityRole="link"
        suppressHighlighting
        onPress={open}>
        Privacy policy
      </Text>
      .{failed ? ` Couldn't open it. Its address is ${PRIVACY_POLICY_URL}` : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  note: {
    textAlign: 'center',
  },
});
