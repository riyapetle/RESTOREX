/**
 * jest.config.js — Jest runner config for the RESTOREX API tests.
 *
 * Only *.spec.js files are run by Jest. The older unit tests
 * (tests/*.test.js) use the Node built-in test runner and are kept working
 * by the "test:unit:node" script, so nothing that already passes is lost.
 *
 * API tests talk to a REAL MongoDB (no mocking of persistence — the point
 * is to prove Mongo round-trips). They always use a separate database
 * (restorex_test) that is wiped before every suite, so the dev/demo data in
 * `restorex` is never touched.
 */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.spec.js'],
  setupFiles: ['<rootDir>/tests/helpers/envSetup.js'],
  // Mongoose + supertest suites share one mongod: serial is steadier and
  // keeps the per-suite database wipes from racing each other.
  maxWorkers: 1,
  testTimeout: 30000,
  verbose: false,
};
