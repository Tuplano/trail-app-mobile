import { ApiError, errorMessage, isNetworkError, NETWORK_ERROR_MESSAGE } from '@/api/errors';

export type FieldErrors = Record<string, string>;

export type SignInForm = { email: string; password: string };
export type SignUpForm = SignInForm & {
  username: string;
  displayName: string;
  /** Typed a second time to catch a typo, since the password is hidden. Not sent to the API. */
  confirmPassword: string;
};

// Same rules as the API's RegisterDto, checked here so mistakes show instantly.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME = /^[a-zA-Z0-9_]+$/;

/** A new password and the second time it was typed. */
type NewPassword = Pick<SignUpForm, 'password' | 'confirmPassword'>;

export function validateEmail(email: string): FieldErrors {
  return EMAIL.test(email.trim()) ? {} : { email: 'Enter a valid email.' };
}

/** The API's password rule (shared by sign-up and the password reset). */
function validateNewPassword({ password, confirmPassword }: NewPassword): FieldErrors {
  const errors: FieldErrors = {};
  if (password.length < 8) errors.password = 'Use at least 8 characters.';
  else if (password.length > 128) errors.password = 'Use 128 characters or fewer.';

  if (!confirmPassword) errors.confirmPassword = 'Type your password again.';
  else if (confirmPassword !== password) errors.confirmPassword = "Passwords don't match.";
  return errors;
}

export function validateSignIn(form: SignInForm): FieldErrors {
  const errors = validateEmail(form.email);
  if (!form.password) errors.password = 'Enter your password.';
  return errors;
}

/** The API's username rule (shared by sign-up and PATCH /me). Expects a trimmed value. */
export function usernameError(username: string): string | null {
  if (username.length < 3 || username.length > 30) return 'Use 3 to 30 characters.';
  if (!USERNAME.test(username)) return 'Use only letters, numbers, and underscores.';
  return null;
}

/** The API's display name rule (shared by sign-up and PATCH /me). Expects a trimmed value. */
export function displayNameError(displayName: string): string | null {
  if (!displayName) return 'Enter your name.';
  if (displayName.length > 50) return 'Use 50 characters or fewer.';
  return null;
}

export function validateSignUp(form: SignUpForm): FieldErrors {
  const errors = { ...validateEmail(form.email), ...validateNewPassword(form) };

  const username = usernameError(form.username.trim());
  if (username) errors.username = username;

  const displayName = displayNameError(form.displayName.trim());
  if (displayName) errors.displayName = displayName;
  return errors;
}

/**
 * The digits of what was typed or pasted into the code field, at most six:
 * "123 456" and "Your code: 123456" both work. Text, not a number, because a
 * code can start with 0.
 */
export function cleanResetCode(typed: string): string {
  return typed.replace(/[^0-9]/g, '').slice(0, 6);
}

export function validateReset(form: NewPassword & { code: string }): FieldErrors {
  const errors = validateNewPassword(form);
  if (form.code.length !== 6) errors.code = 'Enter the 6 digits from the email.';
  return errors;
}

/** "Taken" conflicts come back without field details, so map their codes to a field. */
const FIELD_FOR_CODE: Record<string, string> = {
  EMAIL_TAKEN: 'email',
  USERNAME_TAKEN: 'username',
};

/**
 * Splits a failed request into messages under specific fields and one general
 * message for the top of the form.
 */
export function describeAuthError(error: unknown): { fields: FieldErrors; form: string | null } {
  if (!error) return { fields: {}, form: null };
  // No response at all (offline) or an unexpected bug.
  if (!(error instanceof ApiError)) return { fields: {}, form: errorMessage(error) };
  const field = FIELD_FOR_CODE[error.code];
  if (field) return { fields: { [field]: error.message }, form: null };
  if (Object.keys(error.fieldErrors).length > 0) return { fields: error.fieldErrors, form: null };
  return { fields: {}, form: error.message };
}

/**
 * Like describeAuthError, for the two password reset screens. `step` is what
 * failed: asking for a code, or setting the new password with it.
 */
export function describeResetError(
  error: unknown,
  step: 'request' | 'confirm',
): { fields: FieldErrors; form: string | null } {
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_RESET_CODE') {
      return {
        fields: {
          code: 'This code is wrong or no longer works. Use the newest email, or send a new code.',
        },
        form: null,
      };
    }
    if (error.status === 429) {
      return { fields: {}, form: 'Too many tries. Wait a minute, then try again.' };
    }
    return describeAuthError(error);
  }
  // The answer can get lost after the server saved the new password, or the
  // phone can fail to save the sign-in. The code is used up by then.
  if (error && step === 'confirm') {
    return {
      fields: {},
      form: isNetworkError(error)
        ? `${NETWORK_ERROR_MESSAGE} If the code stops working, your new password may already be saved: try signing in with it.`
        : 'Something went wrong. Your new password may already be saved: try signing in with it.',
    };
  }
  return describeAuthError(error);
}
