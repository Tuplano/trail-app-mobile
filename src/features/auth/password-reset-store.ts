import { create } from 'zustand';

/** How long "Send again" waits after a code was asked for. */
export const RESEND_WAIT_S = 60;

type PasswordResetState = {
  /** The account's email, shared by sign-in and the two reset screens. */
  email: string;
  /** When a code was last asked for that email (epoch ms). */
  sentAt: number | null;
  setEmail: (email: string) => void;
  codeSent: (email: string, at: number) => void;
  clear: () => void;
};

const EMPTY = { email: '', sentAt: null };

/**
 * What the forgotten-password screens share. In memory only, and never the
 * code or the password. Not in the address of the screen either, because
 * crash reports can include which screens were opened.
 */
export const usePasswordResetStore = create<PasswordResetState>()((set, get) => ({
  ...EMPTY,
  setEmail: (email) => {
    // The same email keeps its waiting time.
    if (email !== get().email) set({ email, sentAt: null });
  },
  codeSent: (email, sentAt) => set({ email, sentAt }),
  clear: () => set(EMPTY),
}));

/**
 * Whole seconds until another code may be asked for; 0 when it may be. Worked
 * out from the clock, not counted down, so it is right after the hiker was in
 * their mail app and timers stood still.
 */
export function resendWaitS(sentAt: number | null, now: number): number {
  if (sentAt === null) return 0;
  const left = Math.ceil(RESEND_WAIT_S - (now - sentAt) / 1000);
  // `now` can be a moment older than `sentAt`: never show more than the wait.
  return Math.min(Math.max(left, 0), RESEND_WAIT_S);
}
