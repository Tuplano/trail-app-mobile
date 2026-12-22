import { ApiError, NETWORK_ERROR_MESSAGE, errorMessage, isNetworkError } from '@/api/errors';
import { googleSignInMessage } from '@/features/auth/google-messages';
import type { User } from '@/features/auth/session-storage';
import { signOutBlocker } from '@/features/auth/sign-out-rules';
import type { RecorderStatus } from '@/tracking/recorder-store';

/** How the person shows it's really them before the account is deleted. */
export type DeleteConfirmation = 'password' | 'google';

/**
 * Which one the API asks for: the password if the account has one (even with
 * Google connected too), Google only if it doesn't. A user saved by an older
 * app version has no `hasPassword` at all. That isn't a "no", so it counts as
 * a password account until GET /me says otherwise.
 */
export function deleteConfirmation(user: Partial<Pick<User, 'hasPassword'>> | null): DeleteConfirmation {
  return user?.hasPassword === false ? 'google' : 'password';
}

const TOO_MANY_TRIES = 'Too many tries. Wait a minute, then try again.';

/** Where to show why deleting didn't work: under the password, or above the button. */
export type DeleteProblem = { field: string | null; form: string | null };

/** Turns a failed deletion into words for the delete screen. */
export function describeDeleteError(
  error: unknown,
  confirmation: DeleteConfirmation = 'password',
): DeleteProblem {
  // With Google there is no password field to put anything under.
  if (confirmation === 'google') return { field: null, form: googleDeleteMessage(error) };
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_CREDENTIALS') return { field: 'Wrong password.', form: null };
    if (error.code === 'VALIDATION_FAILED') return { field: 'Enter your password.', form: null };
    if (error.status === 429) {
      return { field: null, form: TOO_MANY_TRIES };
    }
    return { field: null, form: error.message };
  }
  if (isNetworkError(error)) return { field: null, form: NETWORK_ERROR_MESSAGE };
  return { field: null, form: errorMessage(error) };
}

/**
 * The same failures when confirming with Google. Sign-in's words are reused
 * where they fit; the ones here would otherwise tell someone without a
 * password to use it, or leave them with no answer after tapping Delete.
 */
function googleDeleteMessage(error: unknown): string | null {
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
  switch (code) {
    case 'INVALID_GOOGLE_TOKEN':
      return "Google didn't confirm it's you. Choose the Google account you sign in to Bakas with.";
    case 'VALIDATION_FAILED':
      return "Bakas couldn't confirm it's you. Please try again.";
    case 'GOOGLE_SIGN_IN_DISABLED':
      return "Google sign-in isn't available right now, so your account can't be deleted yet. Please try again later.";
    case 'DEVELOPER_ERROR':
      return "Google sign-in isn't set up for this version of the app, so your account can't be deleted here.";
    case 'IN_PROGRESS':
      return 'Google sign-in is already open. Finish or close it, then try again.';
  }
  if (error instanceof ApiError && error.status === 429) return TOO_MANY_TRIES;
  return googleSignInMessage(error);
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The warning about what only this phone has: hikes and posts that haven't
 * uploaded are lost too. Null when everything is on the server.
 */
export function notUploadedWarning(counts: { hikes: number; posts: number }): string | null {
  const parts = [
    counts.hikes > 0 ? plural(counts.hikes, 'hike', 'hikes') : null,
    counts.posts > 0 ? plural(counts.posts, 'post', 'posts') : null,
  ].filter((part): part is string => part !== null);
  if (parts.length === 0) return null;
  const what = parts.join(' and ');
  const verb = counts.hikes + counts.posts === 1 ? "isn't" : "aren't";
  const keep = counts.hikes > 0 ? ' Export hikes as GPX first if you want to keep them.' : '';
  return `${what} ${verb} uploaded yet and will be deleted from this phone too.${keep}`;
}

/** Why the delete button is off before anything is typed, or null when it can be used. */
export function deleteBlocker({
  recorder,
  online,
}: {
  recorder: RecorderStatus;
  online: boolean;
}): string | null {
  // Deleting signs out too, so an unfinished or unsaved hike comes first.
  const hikeBlocker = signOutBlocker(recorder);
  if (hikeBlocker) return hikeBlocker;
  if (!online) return 'Deleting your account needs signal.';
  return null;
}
