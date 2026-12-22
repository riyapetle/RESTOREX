/**
 * utils/asyncHandler.js — wraps async controllers so a rejected promise
 * is forwarded to errorHandler, removing try/catch from every controller.
 *
 *   exports.list = asyncHandler(async (req, res) => { ... });
 */
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

module.exports = asyncHandler;
