/**
 * tests/helpers/db.js — one real MongoDB connection shared by a spec file.
 *
 * Why a real database: the point of these tests is that data actually
 * round-trips through Mongoose + MongoDB (unique indexes, enums, casts,
 * $group aggregations). Mocking the driver would hide exactly the class of
 * bugs worth finding. Safety: the URI comes from envSetup.js and always
 * points at `restorex_test`, which is wiped before each suite.
 */
const mongoose = require('mongoose');
const connectDB = require('../../config/db');

// Requiring the models registers them, so resetDb() works even in a spec file
// that never imports app.js.
const MODELS = ['User', 'Service', 'Dependency', 'Simulation', 'RecoveryDrill'].map(
  (name) => require(`../../models/${name}`)
);

/** Open (or reuse) the connection to the test database. */
async function startTestDb() {
  if (mongoose.connection.readyState !== 1) await connectDB();
  // Fail loudly rather than silently testing against the dev database.
  const name = mongoose.connection.name;
  if (!/_test$/.test(name)) {
    throw new Error(`Refusing to run tests against database "${name}" (must end with _test)`);
  }
}

/** Empty every collection, then re-assert indexes (unique constraints included). */
async function resetDb() {
  await Promise.all(MODELS.map((m) => m.deleteMany({})));
  await Promise.all(MODELS.map((m) => m.syncIndexes()));
}

async function stopTestDb() {
  await mongoose.disconnect();
}

/**
 * Ready for the odd test that needs a raw document straight from Mongo.
 * Raw collection access bypasses Mongoose casting, so ids passed to `filter`
 * must be ObjectIds — build them with oid().
 */
function rawFind(collection, filter = {}) {
  return mongoose.connection.collection(collection).find(filter).toArray();
}

/** String id → ObjectId, for raw (driver-level) queries. */
function oid(value) {
  return new mongoose.Types.ObjectId(String(value));
}

module.exports = { startTestDb, stopTestDb, resetDb, rawFind, oid, mongoose };
