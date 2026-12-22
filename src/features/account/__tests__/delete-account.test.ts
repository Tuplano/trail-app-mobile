import { GoogleOneTapSignIn } from 'react-native-nitro-google-signin';

import { api } from '@/api/client';
import { createTestDb } from '@/db/__tests__/test-db';
import { createHike } from '@/db/hikes';
import { prepareDatabase } from '@/db/migrations';
import type { Db } from '@/db/types';
import { useAuthStore } from '@/features/auth/auth-store';

import { deleteAccount, deleteAccountWithGoogle } from '../delete-account';

let mockDb: Db;
jest.mock('@/db/database', () => ({ getDb: async () => mockDb }));
jest.mock('react-native-nitro-google-signin', () => ({
  GoogleOneTapSignIn: {
    configure: jest.fn(async () => {}),
    checkPlayServices: jest.fn(async () => true),
    presentExplicitSignIn: jest.fn(),
  },
  isSuccessResponse: (r: { type: string }) => r.type === 'success',
  isCancelledResponse: (r: { type: string }) => r.type === 'cancelled',
}));
jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) => new Uint8Array(jest.requireActual('node:crypto').randomBytes(count)),
}));
jest.mock('expo-device', () => ({ modelName: 'Pixel 9' }));
jest.mock('expo-file-system', () => ({ File: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 0,
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
jest.mock('@/api/client', () => ({ api: { DELETE: jest.fn() } }));

const sheet = jest.mocked(GoogleOneTapSignIn.presentExplicitSignIn);
const del = jest.mocked(api.DELETE);

const picked = { type: 'success', data: { idToken: 'google-id-token' } };

const signInAs = (id: string, hasPassword: boolean) =>
  useAuthStore.setState({
    status: 'signedIn',
    user: { id, hasPassword },
    session: { accessToken: 'access-1' },
  } as never);

/** Whose hikes are on the phone. */
const hikeOwners = async () =>
  (await mockDb.getAllAsync<{ user_id: string }>('SELECT user_id FROM hikes ORDER BY user_id')).map(
    (row) => row.user_id,
  );

const refuse = (status: number, code: string) =>
  del.mockResolvedValue({
    error: { error: { code, message: 'No.' } },
    response: new Response(null, { status }),
  } as never);

/** Still signed in as Maya, with every hike still on the phone. */
async function expectNothingTouched() {
  expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', user: { id: 'maya' } });
  expect(await hikeOwners()).toEqual(['maya', 'other']);
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockDb = createTestDb();
  await prepareDatabase(mockDb);
  await createHike(mockDb, 'maya', 1000);
  await createHike(mockDb, 'other', 2000);
  sheet.mockResolvedValue(picked as never);
  del.mockResolvedValue({ response: new Response(null, { status: 204 }) } as never);
});

describe('an account that only signs in with Google', () => {
  beforeEach(() => signInAs('maya', false));

  it("is deleted with Google's ID token, then wiped from the phone and signed out", async () => {
    await expect(deleteAccountWithGoogle()).resolves.toBe(true);

    expect(del.mock.calls).toEqual([['/api/v1/me', { body: { googleIdToken: 'google-id-token' } }]]);
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', user: null, session: null });
    expect(await hikeOwners()).toEqual(['other']);
  });

  it("stays as it was when Google's sheet is closed", async () => {
    sheet.mockResolvedValue({ type: 'cancelled' } as never);

    await expect(deleteAccountWithGoogle()).resolves.toBe(false);

    expect(del).not.toHaveBeenCalled();
    await expectNothingTouched();
  });

  it('stays as it was when the server refuses the Google account', async () => {
    refuse(401, 'INVALID_GOOGLE_TOKEN');

    await expect(deleteAccountWithGoogle()).rejects.toMatchObject({ code: 'INVALID_GOOGLE_TOKEN' });

    await expectNothingTouched();
  });

  it("sends nothing when another account is signed in by the time Google's sheet closes", async () => {
    sheet.mockImplementation(async () => {
      signInAs('other', false);
      return picked as never;
    });

    await expect(deleteAccountWithGoogle()).resolves.toBe(false);

    expect(del).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user?.id).toBe('other');
    expect(await hikeOwners()).toEqual(['maya', 'other']);
  });
});

describe('an account with a password', () => {
  beforeEach(() => signInAs('maya', true));

  it('is deleted with only the password, then wiped from the phone and signed out', async () => {
    await deleteAccount({ password: 'secret-123' });

    expect(del.mock.calls).toEqual([['/api/v1/me', { body: { password: 'secret-123' } }]]);
    expect(sheet).not.toHaveBeenCalled();
    expect(useAuthStore.getState().status).toBe('signedOut');
    expect(await hikeOwners()).toEqual(['other']);
  });

  it('stays as it was when the password is wrong', async () => {
    refuse(401, 'INVALID_CREDENTIALS');

    await expect(deleteAccount({ password: 'nope' })).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });

    await expectNothingTouched();
  });
});
