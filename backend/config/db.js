/**
 * config/db.js — MongoDB connection via Mongoose.
 *
 * connectDB() is called once from server.js. The exported function also
 * lets tests reconnect to a different URI. Mongoose keeps the connection
 * in its own singleton, so models can be used anywhere after connectDB().
 */
const mongoose = require('mongoose');
const env = require('./env');

mongoose.set('strictQuery', true);

// Surface connection problems loudly instead of silently queueing forever.
mongoose.connection.on('error', (err) => {
  console.warn(`[db] MongoDB error: ${err.message}`);
});
mongoose.connection.on('disconnected', () => {
  console.warn('[db] MongoDB disconnected.');
});

async function connectDB(uri = env.mongoUri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  console.log(`[db] MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
  return mongoose.connection;
}

module.exports = connectDB;
