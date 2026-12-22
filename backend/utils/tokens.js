/**
 * utils/tokens.js — JWT sign/verify helpers, kept out of controllers
 * so the token shape and lifetime are defined once.
 */
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const ApiError = require('./ApiError');

/** Issue a token for a user document. */
function signToken(user) {
  return jwt.sign(
    { sub: String(user._id), role: user.role, email: user.email },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

/** Verify a token or throw a 401 ApiError. */
function verifyToken(token) {
  try {
    return jwt.verify(token, env.jwtSecret);
  } catch {
    throw new ApiError(401, 'Token is invalid or has expired');
  }
}

module.exports = { signToken, verifyToken };
