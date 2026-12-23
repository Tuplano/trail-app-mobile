import { useMutation } from '@tanstack/react-query';
import * as Device from 'expo-device';

import { api } from '@/api/client';
import { toApiError } from '@/api/errors';
import type { components } from '@/api/schema';
import { forgetPushToken } from '@/features/notifications/push-token';

import { useAuthStore } from './auth-store';
import { usePasswordResetStore } from './password-reset-store';

type LoginBody = components['schemas']['LoginDto'];
type RegisterBody = components['schemas']['RegisterDto'];
type ConfirmResetBody = Omit<components['schemas']['ConfirmResetDto'], 'deviceName'>;

/** Shown in the API's signed-in devices list, e.g. "Pixel 9". */
const deviceName = Device.modelName?.slice(0, 100) || undefined;

export function useSignIn() {
  return useMutation({
    mutationFn: async (body: Omit<LoginBody, 'deviceName'>) => {
      const { data, error, response } = await api.POST('/api/v1/auth/login', {
        body: { ...body, deviceName },
      });
      if (!data) throw toApiError(error, response);
      await useAuthStore.getState().signIn(data);
    },
  });
}

export function useSignUp() {
  return useMutation({
    mutationFn: async (body: Omit<RegisterBody, 'deviceName'>) => {
      const { data, error, response } = await api.POST('/api/v1/auth/register', {
        body: { ...body, deviceName },
      });
      if (!data) throw toApiError(error, response);
      await useAuthStore.getState().signIn(data);
    },
  });
}

/**
 * While a call is under way, a second one joins it instead of sending
 * another request: a double tap must not email two codes, or use a code
 * twice and show an error for a password that was in fact changed.
 */
function oneAtATime<Input>(send: (input: Input) => Promise<void>) {
  let underWay: Promise<void> | null = null;
  return (input: Input): Promise<void> => {
    underWay ??= send(input).finally(() => {
      underWay = null;
    });
    return underWay;
  };
}

/**
 * Asks for a reset code by email. Succeeds whether or not the email has an
 * account: the API doesn't tell.
 */
export const requestPasswordReset = oneAtATime(async (typedEmail: string) => {
  const email = typedEmail.trim();
  const { error, response } = await api.POST('/api/v1/auth/password-reset/request', {
    body: { email },
  });
  if (!response.ok) throw toApiError(error, response);
  usePasswordResetStore.getState().codeSent(email, Date.now());
});

/** Sets the new password with the emailed code, then signs in like useSignIn. */
export const confirmPasswordReset = oneAtATime(async (body: ConfirmResetBody) => {
  const { data, error, response } = await api.POST('/api/v1/auth/password-reset/confirm', {
    body: { ...body, deviceName },
  });
  if (!data) throw toApiError(error, response);
  await useAuthStore.getState().signIn(data);
  usePasswordResetStore.getState().clear();
});

export function useRequestPasswordReset() {
  return useMutation({ mutationFn: requestPasswordReset });
}

export function useConfirmPasswordReset() {
  return useMutation({ mutationFn: confirmPasswordReset });
}

/**
 * Signs out on this device straight away, then tells the API to revoke the
 * refresh token and stop pushes to this phone. If those calls fail
 * (offline), the token simply expires.
 */
export async function signOut(): Promise<void> {
  const { session, clear } = useAuthStore.getState();
  forgetPushToken(session?.accessToken).catch((error: unknown) =>
    console.warn('Could not stop push notifications', error),
  );
  await clear(); // also clears what's in memory (see session-end.ts)
  if (session) {
    // Fine if a refresh traded this token in meanwhile: the API ends the whole
    // sign-in it belongs to, newer tokens included.
    api
      .POST('/api/v1/auth/logout', { body: { refreshToken: session.refreshToken } })
      .catch(() => {});
  }
}
