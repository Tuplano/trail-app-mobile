import { resendWaitS, usePasswordResetStore } from '../password-reset-store';

const T0 = Date.UTC(2026, 11, 23, 6, 0, 0);
const store = () => usePasswordResetStore.getState();

beforeEach(() => store().clear());

describe('resendWaitS', () => {
  it('counts down from 60 seconds and stops at 0', () => {
    expect(resendWaitS(T0, T0)).toBe(60);
    expect(resendWaitS(T0, T0 + 1)).toBe(60);
    expect(resendWaitS(T0, T0 + 59_001)).toBe(1);
    expect(resendWaitS(T0, T0 + 60_000)).toBe(0);
  });

  it('is over after ten minutes in the mail app, without having ticked', () => {
    expect(resendWaitS(T0, T0 + 10 * 60_000)).toBe(0);
  });

  it("doesn't wait before any code was asked for", () => {
    expect(resendWaitS(null, T0)).toBe(0);
  });

  it('never shows more than 60 when the last tick was before the sending', () => {
    expect(resendWaitS(T0, T0 - 5000)).toBe(60);
  });
});

describe('the email shared by the screens', () => {
  it('keeps the waiting time for the same email, not for another', () => {
    store().codeSent('maya@example.com', T0);
    store().setEmail('maya@example.com');
    expect(store()).toMatchObject({ email: 'maya@example.com', sentAt: T0 });
    store().setEmail('jo@example.com');
    expect(store()).toMatchObject({ email: 'jo@example.com', sentAt: null });
  });

  it('waits again after a second code', () => {
    store().codeSent('maya@example.com', T0);
    store().codeSent('maya@example.com', T0 + 90_000);
    expect(resendWaitS(store().sentAt, T0 + 91_000)).toBe(59);
  });
});
