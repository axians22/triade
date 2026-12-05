import { HttpException, HttpStatus } from '@nestjs/common';

/** Stable error codes shared with the web panel (ADR 0005). The panel picks its text from the code. */
export enum ErrorCode {
  VALIDATION_FAILED = 'validation_failed',
  UNAUTHENTICATED = 'unauthenticated',
  FORBIDDEN = 'forbidden',
  ORIGIN_NOT_ALLOWED = 'origin_not_allowed',
  NOT_FOUND = 'not_found',
  CONFLICT = 'conflict',
  PAYLOAD_TOO_LARGE = 'payload_too_large',
  RATE_LIMITED = 'rate_limited',
  DATABASE_UNAVAILABLE = 'database_unavailable',
  /** 503: the Google OAuth client is not set (Settings, or the setup screen). */
  GOOGLE_NOT_CONFIGURED = 'google_not_configured',
  /** 401: the Google ID token is invalid, expired or for another client. */
  INVALID_GOOGLE_TOKEN = 'invalid_google_token',
  /** 503: Google could not be reached to check the sign-in. */
  GOOGLE_UNAVAILABLE = 'google_unavailable',
  /** 403: the first-admin setup code is wrong (or already used). */
  SETUP_CODE_INVALID = 'setup_code_invalid',
  /** 409: an admin already exists, so the setup code is no longer accepted. */
  SETUP_CLOSED = 'setup_closed',
  /** 409: the change would leave no admin. */
  LAST_ADMIN = 'last_admin',
  /** 503: no AI provider in the order has a key. */
  AI_KEY_MISSING = 'ai_key_missing',
  /** 503: every AI provider that was tried rejected its key. */
  AI_KEY_INVALID = 'ai_key_invalid',
  /** 503: every AI attempt hit the provider's rate limit or quota. */
  AI_RATE_LIMITED = 'ai_rate_limited',
  /** 504: every AI attempt took too long. */
  AI_TIMEOUT = 'ai_timeout',
  /** 502: every AI attempt answered something unusable (not JSON, or not the expected shape). */
  AI_BAD_OUTPUT = 'ai_bad_output',
  /** 502: the AI did not answer (mixed or unknown failures). */
  AI_UNAVAILABLE = 'ai_unavailable',
  /** 409: another niche already uses this slug. */
  SLUG_TAKEN = 'slug_taken',
  /** 409: the niche still has channels or videos. */
  NICHE_IN_USE = 'niche_in_use',
  /** 409: the niche already has an active channel in this language. */
  CHANNEL_EXISTS = 'channel_exists',
  /** 409: the channel is disconnected. */
  CHANNEL_INACTIVE = 'channel_inactive',
  /** 409: the channel's niche has no north yet. */
  NORTH_MISSING = 'north_missing',
  /** 409: the video's state does not allow this action (retry, cancel). */
  INVALID_STATE = 'invalid_state',
  /** 409: a Discovery run is already queued or running. */
  DISCOVERY_RUNNING = 'discovery_running',
  /** 409: neither a Pexels nor a Pixabay key. */
  STOCK_KEY_MISSING = 'stock_key_missing',
  /** 502: the photo site did not give a usable answer. */
  STOCK_UNAVAILABLE = 'stock_unavailable',
  INTERNAL = 'internal',
}

/** The API error body (ADR 0005): `{ error, message?, details? }`; the HTTP status is the response status. */
export interface ErrorBody {
  error: ErrorCode;
  message?: string;
  details?: unknown;
}

/** An HTTP error carrying a stable code. Throw this instead of bare Nest exceptions. */
export class AppException extends HttpException {
  constructor(
    readonly code: ErrorCode,
    message: string,
    status: number,
    readonly details?: unknown,
  ) {
    super({ error: code, message, ...(details === undefined ? {} : { details }) }, status);
  }

  static validation(details: unknown): AppException {
    return new AppException(ErrorCode.VALIDATION_FAILED, 'Request validation failed', HttpStatus.BAD_REQUEST, details);
  }

  static notFound(message = 'Not found'): AppException {
    return new AppException(ErrorCode.NOT_FOUND, message, HttpStatus.NOT_FOUND);
  }

  static forbidden(code: ErrorCode = ErrorCode.FORBIDDEN, message = 'Forbidden'): AppException {
    return new AppException(code, message, HttpStatus.FORBIDDEN);
  }

  static unauthenticated(message = 'Authentication required'): AppException {
    return new AppException(ErrorCode.UNAUTHENTICATED, message, HttpStatus.UNAUTHORIZED);
  }
}

/** Code used for plain Nest/HTTP exceptions that were not thrown as AppException. */
export function codeForStatus(status: number): ErrorCode {
  switch (status) {
    case 400:
      return ErrorCode.VALIDATION_FAILED;
    case 401:
      return ErrorCode.UNAUTHENTICATED;
    case 403:
      return ErrorCode.FORBIDDEN;
    case 404:
      return ErrorCode.NOT_FOUND;
    case 409:
      return ErrorCode.CONFLICT;
    case 413:
      return ErrorCode.PAYLOAD_TOO_LARGE;
    case 429:
      return ErrorCode.RATE_LIMITED;
    default:
      // Any other 4xx is still the client's mistake (405, 415...): never INTERNAL.
      return status >= 400 && status < 500 ? ErrorCode.VALIDATION_FAILED : ErrorCode.INTERNAL;
  }
}
