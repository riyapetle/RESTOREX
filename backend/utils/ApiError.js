/**
 * utils/ApiError.js — an Error with an HTTP status code and optional
 * structured details (e.g. a list of validation errors).
 *   throw new ApiError(409, 'Dependency already exists')
 */
class ApiError extends Error {
  /**
   * @param {number} statusCode HTTP status to respond with
   * @param {string} message client-safe message
   * @param {*} [details] extra JSON included in the response body
   */
  constructor(statusCode, message, details) {
    super(message);
    this.statusCode = statusCode;
    this.expose = true; // safe to show this message to the client
    this.details = details;
    Error.captureStackTrace(this, ApiError);
  }
}

module.exports = ApiError;
