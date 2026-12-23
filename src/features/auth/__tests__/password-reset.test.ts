import { api } from '@/api/client';

import { confirmPasswordReset, requestPasswordReset } from '../auth-api';
import { useAuthStore } from '../auth-store';
import { usePasswordResetStore } from '../password-reset-store';

jest.mock('expo-device', () => ({ modelName: 'Pixel 9' }));
jest.mock('@/features/notifications/push-token', () => ({ forgetPushToken: jest.fn() }));
// An in-memory stand-in for the phone's keychain/keystore.
const mockKeychain = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 0,
  getItemAsync: jest.fn(async (key: string) => mockKeychain.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockKeychain.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockKeychain.delete(key);
  }),
}));
jest.mock('@/api/client', () => ({ api: { POST: jest.fn() } }));

const post = jest.mocked(api.POST);

const session = {
  accessToken: 'access-1',
  accessTokenExpiresAt: '2026-12-23T00:15:00.000Z',
  refreshToken: 'refresh-1',
  refreshTokenExpiresAt: '2027-03-23T00:00:00.000Z',
};
const user = { id: 'maya', email: 'maya@example.com' };
const body = { email: 'maya@example.com', code: '004217', password: 'trail-mix-42' };

const refuse = (status: number, code: string) =>
  post.mockResolvedValue({
    error: { error: { code, message: 'No.' } },
    response: new Response(null, { status }),
  } as never);

beforeEach(() => {
  jest.clearAllMocks();
  mockKeychain.clear();
  useAuthStore.setState({ status: 'signedOut', user: null, session: null });
  usePasswordResetStore.getState().clear();
});

describe('requestPasswordReset', () => {
  // What the API sends: 204, without a body.
  beforeEach(() =>
    post.mockResolvedValue({ response: new Response(null, { status: 204 }) } as never),
  );

  it('asks for a code and starts the wait', async () => {
    await requestPasswordReset(' maya@example.com ');

    expect(post.mock.calls).toEqual([
      ['/api/v1/auth/password-reset/request', { body: { email: 'maya@example.com' } }],
    ]);
    const { email, sentAt } = usePasswordResetStore.getState();
    expect(email).toBe('maya@example.com');
    expect(Date.now() - sentAt!).toBeLessThan(5000);
  });

  it('starts no wait when it failed, so the hiker can try again at once', async () => {
    refuse(429, 'TOO_MANY_REQUESTS');
    await expect(requestPasswordReset(user.email)).rejects.toMatchObject({ status: 429 });
    post.mockRejectedValue(new TypeError('Network request failed'));
    await expect(requestPasswordReset(user.email)).rejects.toBeInstanceOf(TypeError);

    expect(usePasswordResetStore.getState().sentAt).toBeNull();
  });

  it('sends one request for a double tap, and another one later', async () => {
    await Promise.all([requestPasswordReset(user.email), requestPasswordReset(user.email)]);
    expect(post).toHaveBeenCalledTimes(1);
    await requestPasswordReset(user.email);
    expect(post).toHaveBeenCalledTimes(2);
  });
});

describe('confirmPasswordReset', () => {
  beforeEach(() => {
    usePasswordResetStore.getState().codeSent(user.email, 1);
    post.mockResolvedValue({ data: { ...session, user }, response: new Response() } as never);
  });

  it('signs in, stays signed in after a restart, and forgets the email', async () => {
    await confirmPasswordReset(body);

    expect(post.mock.calls).toEqual([
      ['/api/v1/auth/password-reset/confirm', { body: { ...body, deviceName: 'Pixel 9' } }],
    ]);
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', user, session });
    expect(usePasswordResetStore.getState()).toMatchObject({ email: '', sentAt: null });

    await useAuthStore.getState().hydrate();
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', user, session });
    // Neither the code nor the password is kept on the phone.
    expect([...mockKeychain.values()].join()).not.toMatch(/004217|trail-mix/);
  });

  it('stays signed out and keeps the email when the code is refused', async () => {
    refuse(400, 'INVALID_RESET_CODE');

    await expect(confirmPasswordReset(body)).rejects.toMatchObject({ code: 'INVALID_RESET_CODE' });
    expect(useAuthStore.getState().status).toBe('signedOut');
    expect(usePasswordResetStore.getState()).toMatchObject({ email: user.email, sentAt: 1 });
  });

  it('uses the code once for a double tap', async () => {
    await Promise.all([confirmPasswordReset(body), confirmPasswordReset(body)]);
    expect(post).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().status).toBe('signedIn');
  });
});
