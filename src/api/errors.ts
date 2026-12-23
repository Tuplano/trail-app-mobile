import type { components } from './schema';

type ErrorBody = components['schemas']['ErrorResponse'];

/** An API failure in a shape screens can show: a message plus per-field messages. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function isErrorBody(value: unknown): value is ErrorBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    'error' in value &&
    typeof (value as ErrorBody).error?.message === 'string'
  );
}

/** Turns openapi-fetch's `error` and `response` into an ApiError. */
export function toApiError(error: unknown, response: Response): ApiError {
  if (!isErrorBody(error)) {
    return new ApiError(`Request failed (${response.status})`, response.status, 'UNKNOWN');
  }
  const fieldErrors: Record<string, string> = {};
  for (const detail of error.error.details ?? []) {
    fieldErrors[detail.path] ??= detail.message;
  }
  return new ApiError(error.error.message, response.status, error.error.code, fieldErrors);
}

/** fetch rejects (instead of returning a response) when there is no connection. */
export const NETWORK_ERROR_MESSAGE = "Can't reach Bakas right now. Check your connection.";

/** Shown instead of sending something that needs signal and doesn't wait for it. */
export const NO_SIGNAL_MESSAGE = "No signal. Try again when you're back online.";

/**
 * Whether a request failed because the server couldn't be reached (no
 * signal, airplane mode), rather than because the server said no. The app's
 * fetch is expo/fetch, which throws its own FetchError ("fetch failed: …",
 * not exported, name "Error"); other fetches throw a TypeError.
 */
export function isNetworkError(error: unknown): boolean {
  return (
    error instanceof TypeError ||
    (error instanceof Error && error.message.startsWith('fetch failed'))
  );
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (isNetworkError(error)) return NETWORK_ERROR_MESSAGE;
  return 'Something went wrong. Please try again.';
}

const GONE_MESSAGES: Record<string, string> = {
  POST_NOT_FOUND: "This post isn't available anymore.",
  COMMENT_NOT_FOUND: "This comment isn't available anymore.",
  USER_NOT_FOUND: "This person isn't available anymore.",
};

/**
 * What to say when a post, comment or person can't be reached anymore, or
 * null for any other error. The API answers the same for one that is deleted
 * and one behind a block, so the words must not guess which it was.
 */
export function goneMessage(error: unknown): string | null {
  return error instanceof ApiError ? (GONE_MESSAGES[error.code] ?? null) : null;
}
