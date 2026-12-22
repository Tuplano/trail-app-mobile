import createClient from 'openapi-fetch';

import type { paths } from '@/api/schema';
import { env } from '@/config/env';

import { useAuthStore } from './auth-store';

/** No auth middleware here, so a failing refresh can never trigger another refresh. */
const authClient = createClient<paths>({
  baseUrl: env.apiUrl,
  fetch: (request) => globalThis.fetch(request),
});

/**
 * refreshed:   new tokens are saved
 * signedOut:   the session this was for is gone: the server rejected its refresh
 *              token, or the person signed out meanwhile. Someone may be signed
 *              in again by now, so don't resend the request that needed this.
 * unavailable: offline or the server is struggling; keep the session and try later
 */
export type RefreshResult = 'refreshed' | 'signedOut' | 'unavailable';

/** The refreshes under way, by the refresh token each one is trading in. */
const inFlight = new Map<string, Promise<RefreshResult>>();

/**
 * Trades the refresh token for new tokens. Refresh tokens work once, so
 * concurrent callers share one request instead of racing each other. Only
 * callers for the same session, though: after an account switch, the new
 * account gets its own request and not the outcome of the old one's.
 */
export function refreshSession(): Promise<RefreshResult> {
  const { session } = useAuthStore.getState();
  if (!session) return Promise.resolve('signedOut');

  const { refreshToken } = session;
  let refresh = inFlight.get(refreshToken);
  if (!refresh) {
    refresh = runRefresh(refreshToken).finally(() => inFlight.delete(refreshToken));
    inFlight.set(refreshToken, refresh);
  }
  return refresh;
}

async function runRefresh(refreshToken: string): Promise<RefreshResult> {
  const { setTokens, clearIf } = useAuthStore.getState();

  let result;
  try {
    result = await authClient.POST('/api/v1/auth/refresh', {
      body: { refreshToken },
    });
  } catch {
    // No connection. Staying signed in while offline is the whole point.
    return 'unavailable';
  }

  if (result.data) {
    return (await setTokens(refreshToken, result.data)) ? 'refreshed' : 'signedOut';
  }
  if (result.response.status === 401) {
    await clearIf(({ session }) => session?.refreshToken === refreshToken);
    return 'signedOut';
  }
  return 'unavailable';
}
