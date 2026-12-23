import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BrandMark } from '@/components/ui/brand-mark';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useRequestPasswordReset } from '@/features/auth/auth-api';
import { usePasswordResetStore } from '@/features/auth/password-reset-store';
import { describeResetError, type FieldErrors, validateEmail } from '@/features/auth/validation';

/** Step 1 of a forgotten password: where to send the code. */
export default function ForgotPasswordScreen() {
  const request = useRequestPasswordReset();
  const [email, setEmail] = useState(() => usePasswordResetStore.getState().email);
  const [errors, setErrors] = useState<FieldErrors>({});

  const server = describeResetError(request.error, 'request');

  /** Runs `next` if the email looks like one; otherwise says so. */
  const withValidEmail = (next: () => void) => {
    const found = validateEmail(email);
    setErrors(found);
    if (Object.keys(found).length === 0) next();
  };

  const submit = () =>
    withValidEmail(() =>
      request.mutate(email, {
        // Not called if the hiker left this screen meanwhile.
        onSuccess: () => router.push('/reset-password'),
      }),
    );

  // For when the app was closed while the hiker looked up the code, or no
  // more codes can be sent this hour.
  const haveCode = () =>
    withValidEmail(() => {
      usePasswordResetStore.getState().setEmail(email.trim());
      router.push('/reset-password');
    });

  return (
    <Screen contentStyle={styles.page}>
      <BrandMark />
      <Text variant="display" style={styles.headline}>
        Forgot your password?
      </Text>
      <Text color="muted">
        Enter the email of your account. We will send you a 6-digit code to choose a new password.
      </Text>

      <View style={styles.form}>
        <FormError message={server.form} />
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          error={errors.email ?? server.fields.email}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="send"
          onSubmitEditing={submit}
        />
        <Button
          label="Send code"
          onPress={submit}
          loading={request.isPending}
          style={styles.submit}
        />
        <Button
          label="I already have a code"
          variant="secondary"
          onPress={haveCode}
          disabled={request.isPending}
        />
        <Text
          variant="small"
          color="accentHi"
          accessibilityRole="link"
          suppressHighlighting
          onPress={() => router.dismissTo('/sign-in')}
          style={styles.link}>
          Back to sign in
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 36,
    paddingHorizontal: 28,
    paddingBottom: 44,
  },
  headline: {
    marginTop: 32,
    marginBottom: 10,
  },
  form: {
    gap: 14,
    marginTop: 'auto',
    paddingTop: 32,
  },
  submit: {
    marginTop: 6,
  },
  // Padding for a finger-sized target.
  link: {
    alignSelf: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    fontSize: 14,
  },
});
