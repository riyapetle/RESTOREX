/**
 * middleware/notFound.js — turns unmatched URLs into a JSON 404
 * instead of Express's HTML page, then hands off to the error handler.
 */
function notFound(req, res, next) {
  const err = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  err.statusCode = 404;
  next(err);
}

module.exports = notFound;
