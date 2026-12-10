import mongoose from 'mongoose';
import { ApiError, OwnershipGuardError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';

export function notFoundRoute(req, _res, next) {
  next(new ApiError(404, 'ROUTE_NOT_FOUND', `No endpoint for ${req.method} ${req.path}.`));
}

/** Maps any error to the standard envelope (BACKEND-ARCHITECTURE §13). Never leaks internals in production. */
function toApiError(err) {
  if (err instanceof ApiError) return err;
  // Provider-neutral AI failures carry their own safe status/code/message (services/ai/errors.js).
  if (err?.name === 'AiProviderError') return new ApiError(err.status, err.code, err.message);
  if (err?.type === 'entity.parse.failed') return new ApiError(400, 'VALIDATION_ERROR', 'Malformed JSON body.');
  if (err?.type === 'entity.too.large') return new ApiError(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large.');
  if (err instanceof mongoose.Error.CastError) return new ApiError(400, 'VALIDATION_ERROR', 'The request contains an invalid value.', [{ field: err.path, message: 'Invalid value.' }]);
  if (err instanceof mongoose.Error.ValidationError) {
    return new ApiError(400, 'VALIDATION_ERROR', 'The request contains invalid fields.', Object.values(err.errors).map((e) => ({ field: e.path, message: e.message })));
  }
  if (err?.code === 11000) {
    const key = Object.keys(err.keyPattern ?? {}).join(',');
    if (key.includes('email')) return new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
    if (key.includes('nameKey')) return new ApiError(409, 'DUPLICATE_NAME', 'You already have one with this name.');
    return new ApiError(409, 'CONFLICT', 'This record already exists.');
  }
  if (err?.name === 'MongoServerSelectionError' || err?.name === 'MongoNetworkError' || err?.name === 'MongoNotConnectedError') {
    return new ApiError(503, 'SERVICE_UNAVAILABLE', 'The service is temporarily unavailable. Please try again shortly.');
  }
  return null;
}

export function errorHandler(err, req, res, _next) {
  const mapped = toApiError(err);
  const apiError = mapped ?? new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');

  const logContext = { reqId: req.id, userId: req.user?.id, method: req.method, path: req.path, status: apiError.status, code: apiError.code };
  if (!mapped || err instanceof OwnershipGuardError) logger.error({ ...logContext, err, alert: err instanceof OwnershipGuardError }, 'Unhandled error');
  else if (err?.name === 'AiProviderError') logger.warn(logContext, 'AI request unavailable');
  else if (apiError.status >= 500) logger.error({ ...logContext, err }, apiError.message);
  else if ([401, 403, 429].includes(apiError.status)) logger.warn(logContext, apiError.message);

  const body = { success: false, error: { code: apiError.code, message: apiError.message, requestId: req.id } };
  if (apiError.details?.length) body.error.details = apiError.details;
  if (process.env.NODE_ENV === 'development' && !mapped) body.error.debug = err?.stack;
  res.status(apiError.status).json(body);
}
