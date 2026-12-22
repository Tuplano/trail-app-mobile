import { api } from '@/api/client';

import { useAuthStore } from '../auth-store';
import { refreshSession } from '../refresh-session';
import type { Session, User } from '../session-storage';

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

const tokens = (n: number): Session => ({
  accessToken: `access-${n}`,
  accessTokenExpiresAt: '2026-11-08T00:15:00.000Z',
  refreshToken: `refresh-${n}`,
  refreshTokenExpiresAt: '2026-12-08T00:00:00.000Z',
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const unauthorized = () =>
  json(401, { error: { code: 'UNAUTHORIZED', message: 'Access token expired' } });

/**
 * A fake API server. Only `validToken` is accepted on /me, and /auth/refresh
 * behaves however the test says.
 */
let validToken = 'access-1';
let refreshBehaviour: 'ok' | 'rejected' | 'offline' = 'ok';
const calls: string[] = [];

const fakeFetch = jest.fn(async (request: Request) => {
  const path = new URL(request.url).pathname;
  const auth = request.headers.get('Authorization');
  calls.push(`${path} ${auth ?? '-'}`);

  if (path === '/api/v1/auth/refresh') {
    if (refreshBehaviour === 'offline') throw new TypeError('Network request failed');
    if (refreshBehaviour === 'rejected') return unauthorized();
    validToken = 'access-2';
    return json(200, tokens(2));
  }
  if (path === '/api/v1/me' && request.method === 'DELETE') {
    // Deleting the account with a wrong password.
    return json(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Wrong password' } });
  }
  if (path === '/api/v1/me') {
    return auth === `Bearer ${validToken}` ? json(200, user) : unauthorized();
  }
  return json(404, { error: { code: 'NOT_FOUND', message: path } });
});

const initialState = useAuthStore.getState();

beforeEach(async () => {
  mockKeychain.clear();
  calls.length = 0;
  validToken = 'access-1';
  refreshBehaviour = 'ok';
  globalThis.fetch = fakeFetch as unknown as typeof fetch;
  useAuthStore.setState(initialState, true);
  await useAuthStore.getState().signIn({ ...tokens(1), user });
});

describe('token refresh', () => {
  it('sends the access token with each request', async () => {
    const { data } = await api.GET('/api/v1/me');

    expect(data?.username).toBe('maya');
    expect(calls).toEqual(['/api/v1/me Bearer access-1']);
  });

  it('refreshes on a 401 and retries the request with the new token', async () => {
    validToken = 'access-2'; // the server no longer accepts access-1

    const { data } = await api.GET('/api/v1/me');

    expect(data?.username).toBe('maya');
    expect(calls).toEqual([
      '/api/v1/me Bearer access-1',
      '/api/v1/auth/refresh -', // auth routes never carry the access token
      '/api/v1/me Bearer access-2',
    ]);
    expect(useAuthStore.getState().session?.refreshToken).toBe('refresh-2');
  });

  it("retries correctly with the app's real fetch (expo/fetch)", async () => {
    // expo/fetch's responses aren't instances of the global Response class.
    // openapi-fetch insists middleware returns one, so the retry used to fail
    // with "onResponse: must return new Response() when modifying the response".
    class ExpoLikeResponse {
      constructor(private readonly inner: Response) {}
      get status() {
        return this.inner.status;
      }
      get statusText() {
        return this.inner.statusText;
      }
      get ok() {
        return this.inner.ok;
      }
      get headers() {
        return this.inner.headers;
      }
      get body() {
        return this.inner.body;
      }
      text() {
        return this.inner.text();
      }
      json() {
        return this.inner.json();
      }
      clone() {
        return new ExpoLikeResponse(this.inner.clone());
      }
    }
    globalThis.fetch = (async (request: Request) =>
      new ExpoLikeResponse(await fakeFetch(request))) as unknown as typeof fetch;
    validToken = 'access-2';

    const { data, error } = await api.GET('/api/v1/me');

    expect(error).toBeUndefined();
    expect(data?.username).toBe('maya');
  });

  it('refreshes only once when several requests fail together', async () => {
    validToken = 'access-2';

    const results = await Promise.all([
      api.GET('/api/v1/me'),
      api.GET('/api/v1/me'),
      api.GET('/api/v1/me'),
    ]);

    expect(results.every((r) => r.data?.username === 'maya')).toBe(true);
    expect(calls.filter((c) => c.startsWith('/api/v1/auth/refresh'))).toHaveLength(1);
  });

  it('signs out when the server rejects the refresh token', async () => {
    validToken = 'access-2';
    refreshBehaviour = 'rejected';

    const { data, response } = await api.GET('/api/v1/me');

    expect(data).toBeUndefined();
    expect(response.status).toBe(401);
    expect(useAuthStore.getState().status).toBe('signedOut');
  });

  it("doesn't refresh (or send the password again) when the 401 is a wrong password", async () => {
    const { error, response } = await api.DELETE('/api/v1/me', { body: { password: 'nope' } });

    expect(response.status).toBe(401);
    expect(error).toEqual({ error: { code: 'INVALID_CREDENTIALS', message: 'Wrong password' } });
    expect(calls).toEqual(['/api/v1/me Bearer access-1']);
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', session: tokens(1) });
  });

  it('stays signed in when the refresh fails because there is no connection', async () => {
    validToken = 'access-2';
    refreshBehaviour = 'offline';

    const { response } = await api.GET('/api/v1/me');

    expect(response.status).toBe(401);
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', session: tokens(1) });
  });

  describe('when someone else signs in meanwhile', () => {
    const other: User = { ...user, id: '0190a3c4-0000-7000-8000-000000000002', username: 'jo' };
    const signInOther = async () => {
      await useAuthStore.getState().clear();
      await useAuthStore.getState().signIn({ ...tokens(7), user: other });
    };
    /** Does `action` while the first request to `path` is on its way. */
    const during = (path: string, action: () => Promise<void>) => {
      let done = false;
      globalThis.fetch = (async (request: Request) => {
        const reply = await fakeFetch(request);
        if (!done && new URL(request.url).pathname === path) {
          done = true;
          await action();
        }
        return reply;
      }) as unknown as typeof fetch;
    };

    it("doesn't replay the request as them or refresh their session", async () => {
      validToken = 'access-7'; // only the new account's token works
      during('/api/v1/me', signInOther);

      const { data, response } = await api.GET('/api/v1/me');

      expect(data).toBeUndefined();
      expect(response.status).toBe(401);
      expect(calls).toEqual(['/api/v1/me Bearer access-1']);
      expect(useAuthStore.getState()).toMatchObject({ user: other, session: tokens(7) });
    });

    it("doesn't replay the request when the switch is during the refresh", async () => {
      validToken = 'access-2';
      during('/api/v1/auth/refresh', signInOther);

      const { response } = await api.GET('/api/v1/me');

      expect(response.status).toBe(401);
      expect(calls).toEqual(['/api/v1/me Bearer access-1', '/api/v1/auth/refresh -']);
    });

    it('replays with the new token when the same account signed in again', async () => {
      validToken = 'access-3';
      during('/api/v1/me', async () => {
        await useAuthStore.getState().clear();
        await useAuthStore.getState().signIn({ ...tokens(3), user });
      });

      const { data } = await api.GET('/api/v1/me');

      expect(data?.username).toBe('maya');
      expect(calls).toEqual(['/api/v1/me Bearer access-1', '/api/v1/me Bearer access-3']);
    });
  });
});

describe('a refresh reply that arrives after its session ended', () => {
  const other: User = { ...user, id: '0190a3c4-0000-7000-8000-000000000002', username: 'jo' };
  const signIn = (n: number, who: User) =>
    useAuthStore.getState().signIn({ ...tokens(n), user: who });
  const signOut = () => useAuthStore.getState().clear();

  /** The refresh token of each refresh request, with how to answer it. */
  let refreshes: { refreshToken: string; reply: (response: Response) => void }[];
  /** Lets the requests that were just made reach the fake server. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

  beforeEach(() => {
    refreshes = [];
    globalThis.fetch = (async (request: Request) => {
      if (!request.url.endsWith('/api/v1/auth/refresh')) return fakeFetch(request);
      const { refreshToken } = (await request.json()) as { refreshToken: string };
      return new Promise<Response>((reply) => refreshes.push({ refreshToken, reply }));
    }) as unknown as typeof fetch;
  });

  /** In memory, in the keychain, and after the app is closed and reopened. */
  async function expectSession(expected: { user: User; session: Session } | null) {
    const state = expected
      ? { status: 'signedIn', ...expected }
      : { status: 'signedOut', user: null, session: null };
    expect(useAuthStore.getState()).toMatchObject(state);
    expect(Object.fromEntries(mockKeychain)).toEqual(
      expected
        ? {
            'auth.session': JSON.stringify(expected.session),
            'auth.user': JSON.stringify(expected.user),
          }
        : {},
    );
    useAuthStore.setState(initialState, true);
    await useAuthStore.getState().hydrate();
    expect(useAuthStore.getState()).toMatchObject(state);
  }

  const replies = [
    { reply: 'new tokens', respond: () => json(200, tokens(2)) },
    { reply: 'a 401', respond: unauthorized },
  ];
  const switches = [
    {
      what: 'someone else signed in',
      change: async () => {
        await signOut();
        await signIn(7, other);
      },
      expected: { user: other, session: tokens(7) },
    },
    {
      what: 'the same person signed in again',
      change: async () => {
        await signOut();
        await signIn(3, user);
      },
      expected: { user, session: tokens(3) },
    },
    { what: 'they only signed out', change: signOut, expected: null },
  ];

  it.each(switches.flatMap((s) => replies.map((r) => ({ ...s, ...r }))))(
    'changes nothing when $what and the reply is $reply',
    async ({ change, expected, respond }) => {
      const late = refreshSession();
      await settle();
      await change();
      refreshes[0].reply(respond());

      const result = await late;

      await expectSession(expected);
      expect(result).toBe('signedOut');
    },
  );

  it.each(['first', 'last'])(
    "gives the new account its own refresh when the old one's reply comes %s",
    async (oldReply) => {
      const late = refreshSession();
      await settle();
      await signOut();
      await signIn(7, other);
      const own = refreshSession();
      await settle();
      expect(refreshes.map((r) => r.refreshToken)).toEqual(['refresh-1', 'refresh-7']);

      const answerOld = async () => {
        refreshes[0].reply(json(200, tokens(2)));
        await late;
      };
      if (oldReply === 'first') await answerOld();
      // Still shared, also once the old account's refresh is over.
      const shared = refreshSession();
      await settle();
      expect(refreshes).toHaveLength(2);
      refreshes[1].reply(json(200, tokens(8)));
      await expect(Promise.all([own, shared])).resolves.toEqual(['refreshed', 'refreshed']);
      if (oldReply === 'last') await answerOld();

      await expectSession({ user: other, session: tokens(8) });
    },
  );
});
