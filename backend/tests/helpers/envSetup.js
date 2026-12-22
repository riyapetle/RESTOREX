/**
 * tests/helpers/envSetup.js — environment for every Jest spec file.
 *
 * Registered through jest.config.js `setupFiles`, so it runs BEFORE app.js is
 * required. config/env.js calls dotenv.config(), which never overwrites a
 * variable that is already set — that is what lets us force a test database
 * and a test JWT secret without touching the real .env file.
 */
process.env.NODE_ENV = 'test';
process.env.MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/restorex_test';
process.env.JWT_SECRET = 'restorex-jest-secret-not-for-production-use';
process.env.JWT_EXPIRES_IN = '15m';
process.env.PORT = '5999';
process.env.CLIENT_URL = 'http://localhost:5173';
