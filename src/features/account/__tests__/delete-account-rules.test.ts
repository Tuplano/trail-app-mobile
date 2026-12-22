import { ApiError, NETWORK_ERROR_MESSAGE } from '@/api/errors';

import {
  deleteBlocker,
  deleteConfirmation,
  describeDeleteError,
  notUploadedWarning,
} from '../delete-account-rules';

describe('deleteConfirmation', () => {
  it('asks Google only when the account has no password', () => {
    expect(deleteConfirmation({ hasPassword: false })).toBe('google');
    expect(deleteConfirmation({ hasPassword: true })).toBe('password');
  });

  it('asks for the password when the saved user is too old to say', () => {
    expect(deleteConfirmation({})).toBe('password');
    expect(deleteConfirmation(null)).toBe('password');
  });
});

describe('describeDeleteError', () => {
  it('puts password problems under the password', () => {
    expect(describeDeleteError(new ApiError('Wrong', 401, 'INVALID_CREDENTIALS'))).toEqual({
      field: 'Wrong password.',
      form: null,
    });
    expect(describeDeleteError(new ApiError('Missing', 400, 'VALIDATION_FAILED'))).toEqual({
      field: 'Enter your password.',
      form: null,
    });
  });

  it('says to wait after too many tries, and when there is no connection', () => {
    expect(describeDeleteError(new ApiError('Slow down', 429, 'TOO_MANY_REQUESTS')).form).toMatch(
      /Wait a minute/,
    );
    expect(describeDeleteError(new TypeError('Network request failed')).form).toBe(NETWORK_ERROR_MESSAGE);
  });
});

describe('describeDeleteError when confirming with Google', () => {
  const describeGoogle = (error: unknown) => describeDeleteError(error, 'google');

  it('says which Google account to choose', () => {
    expect(describeGoogle(new ApiError('Failed', 401, 'INVALID_GOOGLE_TOKEN'))).toEqual({
      field: null,
      form: "Google didn't confirm it's you. Choose the Google account you sign in to Bakas with.",
    });
  });

  it('always has something to say, and never about a password', () => {
    const errors = [
      new ApiError('Missing', 400, 'VALIDATION_FAILED'),
      new ApiError('Off', 503, 'GOOGLE_SIGN_IN_DISABLED'),
      { code: 'DEVELOPER_ERROR' },
      { code: 'IN_PROGRESS' },
      { code: 'PLAY_SERVICES_NOT_AVAILABLE' },
      { code: 'ONE_TAP_START_FAILED' },
      new Error('odd'),
    ];
    for (const error of errors) {
      const { field, form } = describeGoogle(error);
      expect(field).toBeNull();
      expect(form).toBeTruthy();
      expect(form).not.toMatch(/password/i);
    }
  });

  it('keeps the usual words for too many tries and no connection', () => {
    expect(describeGoogle(new ApiError('Slow down', 429, 'TOO_MANY_REQUESTS')).form).toMatch(
      /Wait a minute/,
    );
    expect(describeGoogle(new TypeError('Network request failed')).form).toBe(NETWORK_ERROR_MESSAGE);
  });
});

describe('notUploadedWarning', () => {
  it('is quiet when the server has everything', () => {
    expect(notUploadedWarning({ hikes: 0, posts: 0 })).toBeNull();
  });

  it('names what only this phone has, and suggests GPX for hikes', () => {
    expect(notUploadedWarning({ hikes: 1, posts: 0 })).toBe(
      "1 hike isn't uploaded yet and will be deleted from this phone too. Export hikes as GPX first if you want to keep them.",
    );
    expect(notUploadedWarning({ hikes: 2, posts: 1 })).toBe(
      "2 hikes and 1 post aren't uploaded yet and will be deleted from this phone too. Export hikes as GPX first if you want to keep them.",
    );
    expect(notUploadedWarning({ hikes: 0, posts: 3 })).toBe(
      "3 posts aren't uploaded yet and will be deleted from this phone too.",
    );
  });
});

describe('deleteBlocker', () => {
  it('waits for a hike to be finished and saved or discarded, and for signal', () => {
    expect(deleteBlocker({ recorder: 'recording', online: true })).toMatch(/hike in progress/);
    expect(deleteBlocker({ recorder: 'paused', online: true })).toMatch(/hike in progress/);
    expect(deleteBlocker({ recorder: 'idle', online: false })).toMatch(/needs signal/);
    expect(deleteBlocker({ recorder: 'finished', online: true })).toMatch(/Save or discard it/);
    // The hike first: that can be sorted out without signal.
    expect(deleteBlocker({ recorder: 'finished', online: false })).toMatch(/Save or discard it/);
    expect(deleteBlocker({ recorder: 'idle', online: true })).toBeNull();
  });
});
