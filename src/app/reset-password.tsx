import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View } from 'react-native';

import { BrandMark } from '@/components/ui/brand-mark';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useConfirmPasswordReset, useRequestPasswordReset } from '@/features/auth/auth-api';
import { resendWaitS, usePasswordResetStore } from '@/features/auth/password-reset-store';
import {
  cleanResetCode,
  describeResetError,
  type FieldErrors,
  validateReset,
} from '@/features/auth/validation';
import { useNow } from '@/features/record/use-now';

/** Step 2 of a forgotten password: the emailed code and a new password. */
export default function ResetPasswordScreen() {
  const confirm = useConfirmPasswordReset();
  const resend = useRequestPasswordReset();
  // Read once: it is cleared on success, just before this screen goes away.
  const [email] = useState(() => usePasswordResetStore.getState().email);
  const sentAt = usePasswordResetStore((s) => s.sentAt);
  const [form, setForm] = useState({ code: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  // Ticks for as long as this screen is open.
  const wait = resendWaitS(sentAt, useNow(sentAt !== null));

  // Opened by itself, for example from a link: there is no email yet.
  if (!email) return <Redirect href="/forgot-password" />;

  const server = describeResetError(confirm.error, 'confirm');
  const fieldError = (name: string) => errors[name] ?? server.fields[name];
  const update = (name: keyof typeof form) => (value: string) =>
    setForm((f) => ({ ...f, [name]: value }));

  const submit = () => {
    const found = validateReset(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    confirm.mutate({ email, code: form.code, password: form.password });
    // On success the auth store flips to signedIn and the root layout
    // switches to the app on its own, as after signing in.
  };

  const sendAgain = () =>
    resend.mutate(email, {
      onSuccess: () => {
        // The old code no longer works, and neither does what was said of it.
        setForm((f) => ({ ...f, code: '' }));
        setErrors({});
        confirm.reset();
      },
    });

  return (
    <Screen contentStyle={styles.page}>
      <BrandMark />
      <Text variant="display" style={styles.headline}>
        Choose a new password.
      </Text>
      <Text color="muted">
        {sentAt === null
          ? `Enter the newest code we sent to ${email}.`
          : `If an account with this email exists, we sent a code to ${email}. It works for 15 minutes. Check your spam folder too.`}
      </Text>

      <View style={styles.form}>
        <FormError message={server.form ?? describeResetError(resend.error, 'request').form} />
        <TextField
          label="6-digit code"
          value={form.code}
          // No maxLength: it would cut a pasted "123 456" short before the
          // space is taken out.
          onChangeText={(typed) => update('code')(cleanResetCode(typed))}
          error={fieldError('code')}
          placeholder="123456"
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <TextField
          ref={passwordRef}
          label="New password"
          value={form.password}
          onChangeText={update('password')}
          error={fieldError('password')}
          placeholder="At least 8 characters"
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="next"
          onSubmitEditing={() => confirmRef.current?.focus()}
        />
        <TextField
          ref={confirmRef}
          label="Confirm new password"
          value={form.confirmPassword}
          onChangeText={update('confirmPassword')}
          error={fieldError('confirmPassword')}
          placeholder="Type it again"
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <Text variant="small" color="muted2">
          This signs you in here and signs out your other phones. Their hikes stay on them.
        </Text>
        <Button
          label="Save and sign in"
          onPress={submit}
          loading={confirm.isPending}
          disabled={resend.isPending}
        />
        <Button
          label={wait > 0 ? `Send again in ${wait} s` : 'Send again'}
          variant="secondary"
          onPress={sendAgain}
          loading={resend.isPending}
          disabled={wait > 0 || confirm.isPending}
        />
        <Text variant="small" color="muted2" style={styles.note}>
          We send at most 3 codes per hour. Only the newest one works.
        </Text>
        <Text
          variant="small"
          color="accentHi"
          accessibilityRole="link"
          suppressHighlighting
          onPress={() => router.dismissTo('/forgot-password')}
          style={styles.link}>
          Use another email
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
  note: {
    textAlign: 'center',
  },
  // Padding for a finger-sized target.
  link: {
    alignSelf: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    fontSize: 14,
  },
});
