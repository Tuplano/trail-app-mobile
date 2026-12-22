import { useAuthStore } from '../auth-store';
import type { Session, User } from '../session-storage';

// An in-memory stand-in for the phone's keychain/keystore.
const mockKeychain = new Map<string, string>();
/** Lets a test hold up or fail a save or delete before it reaches the keychain. */
let mockBefore: (action: string) => Promise<void> | void = () => {};
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 0,
  getItemAsync: jest.fn(async (key: string) => mockKeychain.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    await mockBefore(`set ${key} ${value}`);
    mockKeychain.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    await mockBefore(`delete ${key}`);
    mockKeychain.delete(key);
  }),
}));

const user: User = {
  id: '0190a3c4-0000-7000-8000-000000000001',
  email: 'maya@example.com',
  username: 'maya',
  displayName: 'Maya Okafor',
  avatarUrl: null,
  createdAt: '2026-11-01T00:00:00.000Z',
  hasPassword: true,
  googleConnected: false,
};

const session: Session = {
  accessToken: 'access-1',
  accessTokenExpiresAt: '2026-11-08T00:15:00.000Z',
  refreshToken: 'refresh-1',
  refreshTokenExpiresAt: '2026-12-08T00:00:00.000Z',
};

const other: User = { ...user, id: '0190a3c4-0000-7000-8000-000000000002', username: 'jo' };
const otherSession: Session = { ...session, accessToken: 'access-7', refreshToken: 'refresh-7' };

const initialState = useAuthStore.getState();

/** Simulates closing and reopening the app: memory is wiped, the keychain is not. */
async function restartApp() {
  useAuthStore.setState(initialState, true);
  await useAuthStore.getState().hydrate();
}

/** Checks who is signed in, in memory and again after a restart (from the keychain). */
async function expectSignedIn(who: User, withSession: Session) {
  const expected = { status: 'signedIn', user: who, session: withSession };
  expect(useAuthStore.getState()).toMatchObject(expected);
  await restartApp();
  expect(useAuthStore.getState()).toMatchObject(expected);
}

async function expectSignedOut() {
  const expected = { status: 'signedOut', user: null, session: null };
  expect(useAuthStore.getState()).toMatchObject(expected);
  expect(mockKeychain.size).toBe(0);
  await restartApp();
  expect(useAuthStore.getState()).toMatchObject(expected);
}

/** Makes the first keychain action starting with `start` wait until it's let go. */
function holdUp(start: string): () => void {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let used = false;
  mockBefore = (action) => {
    if (used || !action.startsWith(start)) return undefined;
    used = true;
    return held;
  };
  return release;
}

/** Long enough for everything that isn't held up to finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

beforeEach(() => {
  mockKeychain.clear();
  mockBefore = () => {};
  useAuthStore.setState(initialState, true);
});

describe('auth store', () => {
  it('starts signed out when nothing is saved', async () => {
    await restartApp();
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', session: null });
  });

  it('stays signed in after the app restarts', async () => {
    await useAuthStore.getState().signIn({ ...session, user });
    await restartApp();

    expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', session, user });
  });

  it('saves new tokens so the next launch uses them', async () => {
    await useAuthStore.getState().signIn({ ...session, user });
    await useAuthStore.getState().setTokens('refresh-1', { ...session, accessToken: 'access-2' });
    await restartApp();

    expect(useAuthStore.getState().session?.accessToken).toBe('access-2');
  });

  it('forgets everything on clear', async () => {
    await useAuthStore.getState().signIn({ ...session, user });
    await useAuthStore.getState().clear();
    await restartApp();

    expect(useAuthStore.getState().status).toBe('signedOut');
    expect(mockKeychain.size).toBe(0);
  });

  it('treats a corrupted saved value as signed out', async () => {
    mockKeychain.set('auth.session', '{not json');
    mockKeychain.set('auth.user', JSON.stringify(user));
    await restartApp();

    expect(useAuthStore.getState().status).toBe('signedOut');
  });
});

describe('a change meant for someone who is no longer signed in', () => {
  beforeEach(async () => {
    await useAuthStore.getState().signIn({ ...session, user });
    await useAuthStore.getState().clear();
  });

  it("doesn't save their details over the new account", async () => {
    await useAuthStore.getState().signIn({ ...otherSession, user: other });

    const saved = await useAuthStore.getState().setUser({ ...user, displayName: 'M' });

    await expectSignedIn(other, otherSession);
    expect(saved).toBe(false);
  });

  it("doesn't save their details after only a sign-out", async () => {
    const saved = await useAuthStore.getState().setUser(user);

    await expectSignedOut();
    expect(saved).toBe(false);
  });

  it("doesn't save their tokens or end the new session", async () => {
    await useAuthStore.getState().signIn({ ...otherSession, user: other });
    const { setTokens, clearIf } = useAuthStore.getState();

    await expect(setTokens('refresh-1', { ...session, refreshToken: 'refresh-2' })).resolves.toBe(false);
    await expect(clearIf((now) => now.session?.refreshToken === 'refresh-1')).resolves.toBe(false);

    await expectSignedIn(other, otherSession);
  });
});

describe('when saving to the phone is slow', () => {
  beforeEach(() => useAuthStore.getState().signIn({ ...session, user }));

  it("a late save of someone's details can't land after the next sign-in", async () => {
    const release = holdUp('set auth.user');
    const { setUser, clear, signIn } = useAuthStore.getState();

    const changes = [setUser(user), clear(), signIn({ ...otherSession, user: other })];
    await settle();
    release();
    await Promise.all(changes);

    await expectSignedIn(other, otherSession);
  });

  it("a late save of someone's details can't land after they signed out", async () => {
    const release = holdUp('set auth.user');
    const { setUser, clear } = useAuthStore.getState();

    const changes = [setUser(user), clear()];
    await settle();
    release();
    await Promise.all(changes);

    await expectSignedOut();
  });

  it("a slow sign-out can't remove the next sign-in", async () => {
    const release = holdUp('delete auth.session');
    const { clear, signIn } = useAuthStore.getState();

    const changes = [clear(), signIn({ ...otherSession, user: other })];
    await settle();
    release();
    await Promise.all(changes);

    await expectSignedIn(other, otherSession);
  });

  it('checks who is signed in when its turn comes, not when it was asked for', async () => {
    const release = holdUp('delete auth.session');
    const { clear, setUser, setTokens } = useAuthStore.getState();

    const out = clear();
    // Still signed in at this moment, but not once the sign-out is done.
    const changes = [setUser(user), setTokens('refresh-1', otherSession)];
    await settle();
    release();
    await out;

    const saved = await Promise.all(changes);

    await expectSignedOut();
    expect(saved).toEqual([false, false]);
  });
});

describe('when saving to the phone fails', () => {
  const failOn = (start: string) => {
    mockBefore = async (action) => {
      if (action.startsWith(start)) throw new Error('Keystore unavailable');
    };
  };

  it("tells the one who asked and doesn't block the next change", async () => {
    await useAuthStore.getState().signIn({ ...session, user });
    failOn('set auth.user');
    const failed = useAuthStore.getState().setUser({ ...user, displayName: 'M' });
    await expect(failed).rejects.toThrow('Keystore unavailable');
    expect(useAuthStore.getState().user).toEqual(user);

    mockBefore = () => {};
    await useAuthStore.getState().clear();
    await useAuthStore.getState().signIn({ ...otherSession, user: other });

    await expectSignedIn(other, otherSession);
  });

  it("never leaves a new sign-in's tokens next to details an old one left behind", async () => {
    // A sign-out that was cut short left the old user, but no tokens.
    mockKeychain.set('auth.user', JSON.stringify(user));
    failOn('set auth.user');

    await expect(
      useAuthStore.getState().signIn({ ...otherSession, user: other }),
    ).rejects.toThrow('Keystore unavailable');

    await restartApp();
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', user: null, session: null });
  });
});
