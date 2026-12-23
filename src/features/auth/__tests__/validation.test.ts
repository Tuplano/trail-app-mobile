import { ApiError } from '@/api/errors';

import {
  cleanResetCode,
  describeAuthError,
  describeResetError,
  validateEmail,
  validateReset,
  validateSignIn,
  validateSignUp,
} from '../validation';

const validSignUp = {
  displayName: 'Maya Okafor',
  username: 'maya_o',
  email: 'maya@example.com',
  password: 'trail-mix-42',
  confirmPassword: 'trail-mix-42',
};

describe('validateSignIn', () => {
  it('accepts a normal email and password', () => {
    expect(validateSignIn({ email: ' maya@example.com ', password: 'x' })).toEqual({});
  });

  it('flags a bad email and an empty password', () => {
    expect(validateSignIn({ email: 'maya', password: '' })).toEqual({
      email: 'Enter a valid email.',
      password: 'Enter your password.',
    });
  });
});

describe('validateSignUp', () => {
  it('accepts a valid form', () => {
    expect(validateSignUp(validSignUp)).toEqual({});
  });

  it.each([
    ['ma', 'Use 3 to 30 characters.'],
    ['maya o', 'Use only letters, numbers, and underscores.'],
    ['maya-o', 'Use only letters, numbers, and underscores.'],
  ])('rejects the username %p', (username, message) => {
    expect(validateSignUp({ ...validSignUp, username }).username).toBe(message);
  });

  it('needs a name and an 8+ character password', () => {
    expect(
      validateSignUp({
        ...validSignUp,
        displayName: '  ',
        password: 'short',
        confirmPassword: 'short',
      }),
    ).toEqual({
      displayName: 'Enter your name.',
      password: 'Use at least 8 characters.',
    });
  });

  it('needs the password typed a second time', () => {
    expect(validateSignUp({ ...validSignUp, confirmPassword: '' }).confirmPassword).toBe(
      'Type your password again.',
    );
  });

  it('flags a confirmation that differs, even by case or a space', () => {
    for (const confirmPassword of ['trail-mix-43', 'Trail-mix-42', 'trail-mix-42 ']) {
      expect(validateSignUp({ ...validSignUp, confirmPassword }).confirmPassword).toBe(
        "Passwords don't match.",
      );
    }
  });
});

describe('cleanResetCode', () => {
  it.each([
    ['123456', '123456'],
    ['004217', '004217'],
    ['123 456', '123456'],
    [' 123-456\n', '123456'],
    ['Your code: 004217', '004217'],
    ['1234567', '123456'],
    ['12', '12'],
    ['abc', ''],
  ])('turns %j into %j', (typed, code) => {
    expect(cleanResetCode(typed)).toBe(code);
  });
});

describe('validateReset', () => {
  const valid = { code: '004217', password: 'trail-mix-42', confirmPassword: 'trail-mix-42' };

  it('accepts a code that starts with 0 and a good password', () => {
    expect(validateReset(valid)).toEqual({});
  });

  it('needs all six digits', () => {
    for (const code of ['', '12345']) {
      expect(validateReset({ ...valid, code })).toEqual({
        code: 'Enter the 6 digits from the email.',
      });
    }
  });

  it.each([
    ['short', 'short'],
    ['x'.repeat(129), 'x'.repeat(129)],
    ['trail-mix-42', ''],
    ['trail-mix-42', 'trail-mix-43'],
  ])('has the same password rules as sign-up', (password, confirmPassword) => {
    const errors = validateReset({ ...valid, password, confirmPassword });
    expect(Object.keys(errors)).toHaveLength(1);
    expect(errors).toEqual(validateSignUp({ ...validSignUp, password, confirmPassword }));
  });
});

describe('validateEmail', () => {
  it('ignores spaces around it and flags anything else', () => {
    expect(validateEmail(' maya@example.com ')).toEqual({});
    expect(validateEmail('maya')).toEqual({ email: 'Enter a valid email.' });
  });
});

describe('describeResetError', () => {
  const offline = new TypeError('Network request failed');

  it('returns nothing when there is no error', () => {
    expect(describeResetError(null, 'confirm')).toEqual({ fields: {}, form: null });
  });

  it('puts a refused code under the code field and says what to do', () => {
    const error = new ApiError('This code is wrong.', 400, 'INVALID_RESET_CODE');
    const { fields, form } = describeResetError(error, 'confirm');
    expect(fields.code).toMatch(/wrong or no longer works.*send a new code/);
    expect(form).toBeNull();
  });

  it('explains too many tries', () => {
    const error = new ApiError('ThrottlerException', 429, 'TOO_MANY_REQUESTS');
    expect(describeResetError(error, 'request').form).toMatch(/Wait a minute/);
  });

  it('explains a missing connection when asking for a code', () => {
    expect(describeResetError(offline, 'request')).toEqual(describeAuthError(offline));
  });

  it('says the new password may already work when the answer got lost', () => {
    for (const error of [offline, new Error('Keystore unavailable')]) {
      expect(describeResetError(error, 'confirm').form).toMatch(/try signing in with it/);
    }
    expect(describeResetError(offline, 'confirm').form).toMatch(/Check your connection/);
  });

  it("shows the API's own messages otherwise", () => {
    const error = new ApiError('Invalid request', 400, 'VALIDATION_FAILED', { password: 'Too small' });
    expect(describeResetError(error, 'confirm').fields).toEqual({ password: 'Too small' });
  });
});

describe('describeAuthError', () => {
  it('returns nothing when there is no error', () => {
    expect(describeAuthError(null)).toEqual({ fields: {}, form: null });
  });

  it('puts "taken" conflicts under the matching field', () => {
    const error = new ApiError('This username is taken.', 409, 'USERNAME_TAKEN');
    expect(describeAuthError(error)).toEqual({
      fields: { username: 'This username is taken.' },
      form: null,
    });
  });

  it('uses per-field details from validation errors', () => {
    const error = new ApiError('Invalid request', 400, 'VALIDATION_FAILED', {
      password: 'Too small',
    });
    expect(describeAuthError(error).fields).toEqual({ password: 'Too small' });
  });

  it('shows other API errors at the top of the form', () => {
    const error = new ApiError('Wrong email or password.', 401, 'INVALID_CREDENTIALS');
    expect(describeAuthError(error)).toEqual({ fields: {}, form: 'Wrong email or password.' });
  });

  it('explains a missing connection', () => {
    const offline = new TypeError('Network request failed');
    expect(describeAuthError(offline).form).toMatch(/Check your connection/);
  });
});
