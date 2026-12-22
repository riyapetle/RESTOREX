/**
 * middleware/errorHandler.js — the single place every error becomes a
 * JSON response with a sensible HTTP status:
 *   ApiError            → its statusCode (+ details when present)
 *   CastError / bad id  → 400
 *   duplicate key E11000→ 409 with the duplicated field names
 *   malformed JSON body → 400
 *   anything else       → 500 (stack trace only in development)
 */
const env = require('../config/env');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || 500;
  let message = err.expose || statusCode < 500 ? err.message : 'Internal server error';
  let details = err.details;

  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path}: "${err.value}" is not a valid id`;
  } else if (err.code === 11000) {
    statusCode = 409;
    const fields = Object.keys(err.keyValue || {}).join(', ');
    message = `Duplicate value for: ${fields || 'a unique field'}`;
  } else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Request body is not valid JSON';
  } else if (err.name === 'ValidationError' && err.errors) {
    // mongoose schema validation
    statusCode = 400;
    message = 'Validation failed';
    details = {
      errors: Object.values(err.errors).map((e) => ({ field: e.path, message: e.message })),
    };
  }

  if (statusCode >= 500) {
    console.error(`[error] ${req.method} ${req.originalUrl} →`, err);
  }

  res.status(statusCode).json({
    message,
    ...(details ? { details } : {}),
    ...(env.isDev && statusCode >= 500 ? { stack: err.stack } : {}),
  });
}

module.exports = errorHandler;
