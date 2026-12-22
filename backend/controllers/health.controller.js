/**
 * controllers/health.controller.js — reports API + database status.
 * Used by the frontend setup check and by deployment probes.
 */
const mongoose = require('mongoose');

exports.getHealth = (req, res) => {
  const dbState = mongoose.connection.readyState; // 0=disconnected 1=connected
  res.status(200).json({
    status: 'ok',
    database: dbState === 1 ? 'connected' : 'disconnected',
    uptime: `${Math.round(process.uptime())}s`,
    timestamp: new Date().toISOString(),
  });
};
