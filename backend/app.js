/**
 * app.js — builds and configures the Express application.
 *
 * Split from server.js so the app can be imported in tests without
 * opening a port or touching the database.
 */
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');

const env = require('./config/env');
const routes = require('./routes');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// --- global middleware -------------------------------------------------
app.use(cors({ origin: env.clientUrl, credentials: true }));
app.use(express.json());
if (env.isDev) {
  app.use(morgan('dev')); // request logging in development only
}

// --- routes -------------------------------------------------------------
// All API routes live under /api and are registered in routes/index.js.
app.use('/api', routes);

// --- 404 + error handling (must come last) ------------------------------
app.use(notFound);
app.use(errorHandler);

module.exports = app;
