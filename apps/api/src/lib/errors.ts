import { ZodError } from 'zod';

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'UNPROCESSABLE'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR'
  | 'SERVICE_UNAVAILABLE';

export interface ErrorDetail {
  field?: string;
  reason: string;
  message?: string;
}

/** Business error carrying the HTTP status, stable code and machine-readable reason. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    readonly reason: string,
    message: string = reason,
    readonly details: ErrorDetail[] = [{ reason }],
  ) {
    super(message);
  }
}

const CODE_BY_STATUS: Record<number, ErrorCode> = {
  400: 'VALIDATION_ERROR',
  413: 'VALIDATION_ERROR',
  401: 'UNAUTHORIZED',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  410: 'NOT_FOUND',
  422: 'UNPROCESSABLE',
  429: 'RATE_LIMITED',
  503: 'SERVICE_UNAVAILABLE',
};

export function requireCondition(
  condition: unknown,
  status = 403,
  reason = 'forbidden',
): asserts condition {
  if (!condition) throw new ApiError(status, CODE_BY_STATUS[status] ?? 'FORBIDDEN', reason);
}

interface DatabaseError {
  code?: string;
  constraint?: string;
  message?: string;
}

const KNOWN_CHECK_REASONS = new Set([
  'invalid_state',
  'invalid_interval',
  'invalid_locality',
  'invalid_assignment',
  'invalid_resource',
  'duplicate_resource',
  'provider_unavailable',
  'studio_unavailable',
  'brief_required',
  'gallery_required',
  'selection_delivery_required',
  'invalid_transition',
  'active_assignment',
  'last_manager',
  'completion_hold_unavailable',
  'portfolio_image_required',
  'reason_required',
  'mutual_cancellation_required',
  'booking_started',
  'shoot_confirmation_closed',
  'submission_too_early',
]);

/** Postgres codes that map to a stable public error. Unknown codes fall through to 500. */
function fromDatabaseError(error: DatabaseError): ApiError | undefined {
  switch (error.code) {
    case '23505':
      if (
        ['bookings_effective_photographer', 'bookings_effective_studio'].includes(
          error.constraint ?? '',
        )
      )
        return new ApiError(409, 'CONFLICT', 'provider_already_booked');
      return new ApiError(
        409,
        'CONFLICT',
        error.constraint?.includes('user_name') ? 'user_name_taken' : 'already_exists',
      );
    case '23P01':
      return new ApiError(409, 'CONFLICT', 'slot_overlap');
    case '40001':
      return new ApiError(409, 'CONFLICT', 'stale_version');
    case '23503':
      return new ApiError(409, 'CONFLICT', 'referenced_resource');
    case '23514': {
      if (
        error.message &&
        ['roster_pending', 'roster_locked', 'roster_ineligible'].includes(error.message)
      )
        return new ApiError(409, 'CONFLICT', error.message);
      const reason =
        error.message && KNOWN_CHECK_REASONS.has(error.message) ? error.message : 'invalid_state';
      return new ApiError(422, 'UNPROCESSABLE', reason);
    }
    case '42501':
      return new ApiError(403, 'FORBIDDEN', 'forbidden');
    case 'P0002':
      return new ApiError(404, 'NOT_FOUND', 'not_found');
    case 'P0001':
      if (error.message === 'ai_budget_exhausted' || error.message === 'ai_daily_limit') {
        return new ApiError(429, 'RATE_LIMITED', error.message);
      }
      return undefined;
    case 'ECONNREFUSED':
    case '57P01':
    case '42P01':
    case '3F000':
      return new ApiError(503, 'SERVICE_UNAVAILABLE', 'database_unavailable');
    default:
      return undefined;
  }
}

function fromZodError(error: ZodError): ApiError {
  return new ApiError(
    400,
    'VALIDATION_ERROR',
    'invalid_input',
    'The request is not valid',
    error.issues.map((issue) => ({
      field: issue.path.join('.') || undefined,
      reason: issue.code,
      message: issue.message,
    })),
  );
}

/** Converts any thrown value into an ApiError without exposing internal messages. */
export function publicError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof ZodError) return fromZodError(error);
  const framework = error as { statusCode?: number; code?: string };
  if (framework.statusCode === 413) {
    return new ApiError(413, 'VALIDATION_ERROR', 'request_too_large', 'The request is too large');
  }
  if (framework.code === 'FST_ERR_CTP_INVALID_JSON_BODY' || framework.statusCode === 400) {
    return new ApiError(400, 'VALIDATION_ERROR', 'invalid_input', 'The request is not valid');
  }
  return (
    fromDatabaseError(error as DatabaseError) ??
    new ApiError(500, 'INTERNAL_ERROR', 'internal_error', 'Unexpected server error')
  );
}
