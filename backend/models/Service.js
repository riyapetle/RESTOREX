/**
 * models/Service.js — an infrastructure service the team tracks DR for.
 * Referenced by ObjectId everywhere (Dependency, Simulation, …), never
 * by name. rto/rpo are in minutes — the core recovery objectives.
 */
const mongoose = require('mongoose');

const SERVICE_TYPES = ['frontend', 'backend', 'database', 'storage', 'authentication', 'payment'];
const SERVICE_STATUSES = ['healthy', 'warning', 'failed'];

const serviceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Service name is required'],
      unique: true, // duplicate names make the catalog ambiguous
      trim: true,
      minlength: [2, 'Service name is too short'],
      maxlength: 80,
    },
    type: { type: String, enum: SERVICE_TYPES, required: [true, 'Service type is required'] },
    status: { type: String, enum: SERVICE_STATUSES, default: 'healthy' },
    rto: {
      type: Number,
      required: [true, 'RTO is required'],
      min: [0, 'RTO cannot be negative'],
      max: [10080, 'RTO cannot exceed 7 days (minutes)'],
    },
    rpo: {
      type: Number,
      required: [true, 'RPO is required'],
      min: [0, 'RPO cannot be negative'],
      max: [10080, 'RPO cannot exceed 7 days (minutes)'],
    },
    description: { type: String, trim: true, default: '', maxlength: 500 },
  },
  { timestamps: true }
);

serviceSchema.index({ type: 1, status: 1 });

module.exports = mongoose.model('Service', serviceSchema);
module.exports.SERVICE_TYPES = SERVICE_TYPES;
module.exports.SERVICE_STATUSES = SERVICE_STATUSES;
