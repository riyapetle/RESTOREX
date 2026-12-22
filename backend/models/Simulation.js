/**
 * models/Simulation.js — one failure simulation ("what breaks if service
 * X goes down"). affectedServices is computed by the simulation
 * controller via graph traversal and stored as a snapshot, so history
 * stays stable even if the service is later renamed or deleted.
 */
const mongoose = require('mongoose');
const { FAILURE_TYPES } = require('../utils/failureScenarios');

const SIMULATION_STATUSES = ['pending', 'completed', 'failed'];

const affectedServiceSchema = new mongoose.Schema(
  {
    serviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
    name: { type: String, required: true },   // snapshot at run time
    type: { type: String, required: true },
    rto: { type: Number, required: true },
    rpo: { type: Number, required: true },
    // 1 = depended on the failed service directly, 2 = indirectly, …
    depth: { type: Number, required: true, min: 1 },
    // full ObjectId path from the failed service to this one
    path: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Service' }],
  },
  { _id: false }
);

const simulationSchema = new mongoose.Schema(
  {
    failedServiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: [true, 'failedServiceId is required'],
    },
    scenarioName: {
      type: String,
      required: [true, 'scenarioName is required'],
      trim: true,
      maxlength: 120,
    },
    // one of the five predefined scenarios (utils/failureScenarios.js);
    // null on documents created before this field existed
    failureType: { type: String, enum: FAILURE_TYPES, default: null },
    // SAFETY MARKER: simulations are analysis-only. RESTOREX never touches
    // real AWS / production resources; this field exists so every record,
    // response and report can state plainly that the run is simulated.
    environment: { type: String, enum: ['simulated'], default: 'simulated' },
    affectedServices: { type: [affectedServiceSchema], default: [] },
    // impact summary computed at run time (kept so history stays stable)
    summary: {
      totalAffected: { type: Number, default: 0 },
      directCount: { type: Number, default: 0 },
      indirectCount: { type: Number, default: 0 },
      maxDepth: { type: Number, default: 0 },
      severity: { type: String, enum: ['none', 'low', 'medium', 'high', 'critical'], default: 'none' },
    },
    status: { type: String, enum: SIMULATION_STATUSES, default: 'pending' },
    // why analysis could not complete (e.g. service deleted before run)
    error: { type: String, default: '' },
  },
  { timestamps: true } // createdAt + updatedAt
);

simulationSchema.index({ failedServiceId: 1, createdAt: -1 });

module.exports = mongoose.model('Simulation', simulationSchema);
module.exports.SIMULATION_STATUSES = SIMULATION_STATUSES;
