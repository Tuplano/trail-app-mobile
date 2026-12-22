import type { Middleware } from 'openapi-fetch';

import { signedInUserId } from '@/features/auth/auth-store';

/**
 * Thrown when work for one account finds that account no longer signed in.
 * It isn't a failure: the work stops, and what's queued stays as it was until
 * that account signs in again.
 */
export class AccountChangedError extends Error {
  constructor() {
    super('The account this was for is no longer signed in');
    this.name = 'AccountChangedError';
  }
}

/**
 * Throws AccountChangedError unless `userId` is the signed-in account. It
 * doesn't wait for anything, so what runs right after it (before the next
 * `await`) still runs with that account signed in.
 */
export function assertSignedInAs(userId: string | null): void {
  // Null is a hike without an owner, which must not match "nobody signed in".
  if (userId === null || signedInUserId() !== userId) throw new AccountChangedError();
}

/**
 * For one API request made for `userId`: refuses to send it when that account
 * is no longer signed in. Pass it as `middleware: [onlyAs(userId)]`.
 *
 * Requests are signed with whatever account is signed in at that moment, and
 * a sync run can outlast a sign-out. A request's own middleware runs after the
 * client's, so this checks once the token is on, just before the request goes.
 */
export function onlyAs(userId: string | null): Middleware {
  return {
    onRequest() {
      assertSignedInAs(userId);
      return undefined;
    },
  };
}

/**
 * Whether work for `userId` stopped because the account changed. Any error
 * counts once another account is signed in: a 401 or a dropped connection
 * then says nothing about the work itself.
 */
export function isAccountChange(error: unknown, userId: string): boolean {
  return error instanceof AccountChangedError || signedInUserId() !== userId;
}
