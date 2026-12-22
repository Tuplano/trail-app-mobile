import { File } from 'expo-file-system';

import { api } from '@/api/client';
import { toApiError } from '@/api/errors';
import { queryClient } from '@/api/query-client';
import { wipeAccountData } from '@/db/account-data';
import { getDb } from '@/db/database';
import { signedInUserId, useAuthStore } from '@/features/auth/auth-store';
import { getGoogleIdToken } from '@/features/auth/google-sign-in';

/** What proves it's them: the password, or a new Google ID token if there is none. */
type DeleteProof = { password: string } | { googleIdToken: string };

/**
 * Deletes the account on the server (DELETE /me, confirmed with the proof),
 * then everything of it on this phone, and signs out. The server goes first:
 * if it refuses (wrong password, another Google account, no signal), nothing
 * on the phone is touched. Throws ApiError or a network error on failure.
 */
export async function deleteAccount(proof: DeleteProof): Promise<void> {
  const userId = signedInUserId();
  const { error, response } = await api.DELETE('/api/v1/me', { body: proof });
  if (!response.ok) throw toApiError(error, response);
  await forgetAccountOnPhone(userId);
}

/**
 * Deletes an account that only signs in with Google: Google asks who they
 * are, and its ID token is the proof. Resolves false when nothing was sent
 * (they closed Google's sheet), true once deleted. Google's own failures are
 * thrown too, with a `code`.
 */
export async function deleteAccountWithGoogle(): Promise<boolean> {
  const userId = signedInUserId();
  const googleIdToken = await getGoogleIdToken();
  if (!googleIdToken) return false;
  // The session can end while the sheet is open. "Delete" was said for the
  // account that was signed in then, never for another one.
  if (!userId || signedInUserId() !== userId) return false;

  await deleteAccount({ googleIdToken });
  return true;
}

/**
 * The phone side, once the server has deleted the account: its database rows
 * (hikes, points, posts, upload queue), its files waiting to upload (photos,
 * imported GPX), the cached server data and the session. Other accounts' data
 * on this phone stays, and so do the phone's settings and offline maps
 * (nothing about the person). A step that fails is logged and the rest still
 * run, so the person always ends up signed out. If someone else signed in
 * while the request was on its way, their session and cache are left alone.
 */
async function forgetAccountOnPhone(userId: string | null): Promise<void> {
  let files: string[] = [];
  try {
    if (userId) files = await wipeAccountData(await getDb(), userId);
  } catch (error) {
    console.warn('Could not clear the hikes on this phone', error);
  }
  for (const uri of files) {
    try {
      const file = new File(uri);
      if (file.exists) file.delete();
    } catch (error) {
      console.warn(`Could not delete ${uri}`, error);
    }
  }

  // The server already ended every sign-in, so there's no logout call to make.
  const ended = await useAuthStore.getState().clearIf(({ user }) => user?.id === userId);
  if (ended) queryClient.clear();
}
