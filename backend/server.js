/**
 * server.js — application entry point.
 *
 * Responsibilities (kept minimal on purpose):
 *  1. Load validated environment config (config/env.js).
 *  2. Build the Express app (app.js).
 *  3. Connect to MongoDB (config/db.js) — non-fatal in development.
 *  4. Start listening, and shut down cleanly on SIGINT/SIGTERM.
 */
const http = require('http');
const app = require('./app');
const env = require('./config/env');
const connectDB = require('./config/db');

const server = http.createServer(app);

async function start() {
  // A failed DB connection must not kill the API in dev — /api/health
  // will simply report database:"disconnected".
  try {
    await connectDB();
  } catch (err) {
    console.warn(`[server] MongoDB connection failed: ${err.message}`);
    console.warn('[server] Continuing without a database (dev mode).');
  }

  server.listen(env.port, () => {
    console.log(`[server] RESTOREX API listening on http://localhost:${env.port}`);
  });
}

function shutdown(signal) {
  console.log(`[server] ${signal} received — shutting down.`);
  server.close(() => process.exit(0));
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start();
