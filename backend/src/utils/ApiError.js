/** Operational error carrying an HTTP status and a stable error code (API-SPECIFICATION §2.11). */
export class ApiError extends Error {
  /**
   * @param {number} status
   * @param {string} code
   * @param {string} message user-safe message
   * @param {Array<{ field: string, message: string }>} [details]
   */
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (code, message, details) => new ApiError(400, code, message, details);
export const validationError = (details, message = 'The request contains invalid fields.') =>
  new ApiError(400, 'VALIDATION_ERROR', message, details);
export const unauthenticated = (code = 'UNAUTHENTICATED', message = 'Please sign in to continue.') => new ApiError(401, code, message);
export const forbidden = (code = 'FORBIDDEN', message = 'You do not have permission to do this.') => new ApiError(403, code, message);
export const notFound = (what = 'Resource') => new ApiError(404, 'NOT_FOUND', `${what} not found.`);
export const conflict = (code, message) => new ApiError(409, code, message);
export const unprocessable = (code, message) => new ApiError(422, code, message);
export const tooManyRequests = (code = 'RATE_LIMITED', message = 'Too many requests. Please try again later.') => new ApiError(429, code, message);
export const serviceUnavailable = (code = 'SERVICE_UNAVAILABLE', message = 'The service is temporarily unavailable.') => new ApiError(503, code, message);

/** Thrown when an owned-model query has no owner filter (programming error → 500). */
export class OwnershipGuardError extends Error {
  constructor(model, op) {
    super(`Ownership guard: ${model}.${op} query without an owner filter`);
    this.name = 'OwnershipGuardError';
  }
}
