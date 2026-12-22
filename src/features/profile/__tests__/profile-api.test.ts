import { queryClient } from '@/api/query-client';
import { useAuthStore } from '@/features/auth/auth-store';
import type { Session, User } from '@/features/auth/session-storage';

import { ME_QUERY_KEY, refreshMe, updateMe } from '../profile-api';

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

const maya: User = {
  id: '0190a3c4-0000-7000-8000-000000000001',
  email: 'maya@example.com',
  username: 'maya',
  displayName: 'Maya Okafor',
  avatarUrl: null,
  createdAt: '2026-11-01T00:00:00.000Z',
  hasPassword: true,
  googleConnected: false,
};
const jo: User = { ...maya, id: '0190a3c4-0000-7000-8000-000000000002', username: 'jo' };
const renamed: User = { ...maya, displayName: 'Maya O.' };

const tokens = (name: string): Session => ({
  accessToken: `access-${name}`,
  accessTokenExpiresAt: '2026-11-08T00:15:00.000Z',
  refreshToken: `refresh-${name}`,
  refreshTokenExpiresAt: '2026-12-08T00:00:00.000Z',
});
const signIn = (user: User) =>
  useAuthStore.getState().signIn({ ...tokens(user.username), user });

const initialState = useAuthStore.getState();

/** What happens while the request is on its way. */
let meanwhile: () => Promise<void>;

beforeEach(async () => {
  mockKeychain.clear();
  queryClient.clear();
  meanwhile = async () => {};
  globalThis.fetch = (async () => {
    await meanwhile();
    return new Response(JSON.stringify(renamed), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  useAuthStore.setState(initialState, true);
  await signIn(maya);
});

// Cached queries keep a cleanup timer, which would hold the test run open.
afterAll(() => queryClient.clear());

/** In memory, and after the app is closed and reopened (from the keychain). */
async function expectSignedInAs(user: User) {
  const expected = { status: 'signedIn', user, session: tokens(user.username) };
  expect(useAuthStore.getState()).toMatchObject(expected);
  useAuthStore.setState(initialState, true);
  await useAuthStore.getState().hydrate();
  expect(useAuthStore.getState()).toMatchObject(expected);
}

describe.each([
  { what: 'GET /me', send: () => refreshMe() },
  { what: 'PATCH /me', send: () => updateMe({ displayName: 'Maya O.' }) },
])('$what', ({ send }) => {
  it("saves the signed-in user's latest details", async () => {
    await send();
    await expectSignedInAs(renamed);
  });

  it('changes nothing when someone else signed in before the reply', async () => {
    meanwhile = async () => {
      await useAuthStore.getState().clear();
      await signIn(jo);
    };

    await send();

    expect(queryClient.getQueryData(ME_QUERY_KEY)).toBeUndefined();
    await expectSignedInAs(jo);
  });

  it('stays signed out when they signed out before the reply', async () => {
    meanwhile = () => useAuthStore.getState().clear();

    await send();

    expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', user: null });
    expect(mockKeychain.size).toBe(0);
  });
});

it('puts an edited profile in the cache', async () => {
  await updateMe({ displayName: 'Maya O.' });
  expect(queryClient.getQueryData(ME_QUERY_KEY)).toEqual(renamed);
});
