import { create } from 'zustand';

import {
  clearSession,
  loadSession,
  saveSession,
  saveSignIn,
  saveUser,
  type Session,
  type User,
} from './session-storage';

type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

type AuthState = {
  status: AuthStatus;
  user: User | null;
  session: Session | null;
  /** Reads the saved session on launch. Never touches the network. */
  hydrate: () => Promise<void>;
  signIn: (result: Session & { user: User }) => Promise<void>;
  /**
   * Saves refreshed tokens, but only if the session still holds
   * `tradedRefreshToken`, the one they were given for. Resolves false (and
   * changes nothing) when that session is gone.
   */
  setTokens: (tradedRefreshToken: string, session: Session) => Promise<boolean>;
  /**
   * Saves the signed-in user's new details. Resolves false (and changes
   * nothing) when `user` isn't the one signed in: a late reply for someone
   * who signed out must not replace the person using the app now.
   */
  setUser: (user: User) => Promise<boolean>;
  /** Forgets the session on this device only (see signOut() for the API call). */
  clear: () => Promise<void>;
  /**
   * Like clear(), but only if `isTheOne` says the current session is the one
   * to end. For replies that may arrive after someone else signed in.
   * Resolves whether it ended.
   */
  clearIf: (isTheOne: (current: SignedIn) => boolean) => Promise<boolean>;
};

type SignedIn = Pick<AuthState, 'user' | 'session'>;

let lastTurn: Promise<unknown> = Promise.resolve();

/**
 * Runs changes to the session one at a time, in the order they were asked
 * for. Saving takes a moment, so without this a slow, older save could finish
 * after a newer sign-in or sign-out and undo it. Whether a change still
 * applies has to be checked inside `change`, once the ones before it are done.
 */
function inTurn<T>(change: () => Promise<T>): Promise<T> {
  const turn = lastTurn.then(change);
  // A failure is for whoever asked; the next change still gets its turn.
  lastTurn = turn.catch(() => {});
  return turn;
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  status: 'loading',
  user: null,
  session: null,

  hydrate: () =>
    inTurn(async () => {
      const saved = await loadSession().catch(() => null);
      set(saved ? { status: 'signedIn', ...saved } : { status: 'signedOut' });
    }),

  signIn: ({ user, ...session }) =>
    inTurn(async () => {
      await saveSignIn(session, user);
      set({ status: 'signedIn', user, session });
    }),

  setTokens: (tradedRefreshToken, session) =>
    inTurn(async () => {
      if (get().session?.refreshToken !== tradedRefreshToken) return false;
      await saveSession(session);
      set({ session });
      return true;
    }),

  setUser: (user) =>
    inTurn(async () => {
      if (get().user?.id !== user.id) return false;
      await saveUser(user);
      set({ user });
      return true;
    }),

  clear: async () => {
    await get().clearIf(() => true);
  },

  clearIf: (isTheOne) =>
    inTurn(async () => {
      if (!isTheOne(get())) return false;
      await clearSession();
      set({ status: 'signedOut', user: null, session: null });
      return true;
    }),
}));

/**
 * The signed-in account's id, for code outside screens (sync, the recorder).
 * Hikes and posts on the phone belong to an account, and everything reads or
 * uploads only this one's. Null when signed out.
 */
export function signedInUserId(): string | null {
  return useAuthStore.getState().user?.id ?? null;
}

/** Like signedInUserId(), for actions that only make sense signed in. */
export function requireSignedInUserId(): string {
  const id = signedInUserId();
  if (!id) throw new Error('Not signed in');
  return id;
}
