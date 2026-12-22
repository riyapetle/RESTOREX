/**
 * models/Dependency.js — "sourceServiceId depends on dependsOnServiceId".
 * The unique compound index makes duplicate edges impossible at the
 * database level; self-edges and cycles are rejected in the controller.
 */
const mongoose = require('mongoose');

const dependencySchema = new mongoose.Schema(
  {
    sourceServiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
    },
    dependsOnServiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
    },
  },
  { timestamps: true }
);

dependencySchema.index(
  { sourceServiceId: 1, dependsOnServiceId: 1 },
  { unique: true, name: 'unique_dependency' }
);

module.exports = mongoose.model('Dependency', dependencySchema);
