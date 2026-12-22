/**
 * config/env.js — single source of truth for environment variables.
 * Nothing else in the backend reads process.env directly, so defaults
 * and warnings live in exactly one place.
 */
require('dotenv').config();

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/restorex',
  // Comma-separated list of allowed browser origins.
  clientUrl: (process.env.CLIENT_URL || 'http://localhost:5173').split(','),
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
};

env.isDev = env.nodeEnv === 'development';

if (!process.env.MONGO_URI) {
  console.warn('[env] MONGO_URI not set — using default local MongoDB URI.');
}
if (!env.jwtSecret) {
  if (!env.isDev) {
    throw new Error('[env] JWT_SECRET must be set in production.');
  }
  env.jwtSecret = 'restorex-dev-only-secret-change-me';
  console.warn('[env] JWT_SECRET not set — using an INSECURE dev secret.');
}

module.exports = env;
