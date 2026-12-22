/**
 * models/RecoveryDrill.js — a real (or tabletop) recovery exercise run
 * against a simulation. rto/rpo are snapshots of the failed service when
 * the drill started, so scoring stays fair even if objectives change.
 * readinessScore (0-100) is the transparent Recovery Readiness Score from
 * utils/recoveryScore.js (backup 25 · checklist 20 · dependencies 20 ·
 * RTO 20 · documentation 15), computed only from saved data. The full
 * per-category breakdown with award/deduct reasons is stored in
 * scoreBreakdown so every score stays explainable after the fact.
 * recoveryEvidence holds the facts the score is built from — it is
 * recorded via PATCH /:id/evidence, never assumed.
 */
const mongoose = require('mongoose');
const { FAILURE_TYPES } = require('../utils/failureScenarios');
const { DEP_VERIFICATION_STATUSES } = require('../utils/recoveryScore');

const DRILL_STATUSES = ['scheduled', 'in_progress', 'completed', 'failed'];
const STEP_STATUSES = ['pending', 'completed', 'failed'];

const backupVerificationSchema = new mongoose.Schema(
  {
    restored: { type: Boolean, default: false },          // backup actually restored?
    backupRef: { type: String, trim: true, maxlength: 200, default: '' }, // which backup/snapshot
    integrityVerified: { type: Boolean, default: false }, // restored data checked?
    verifiedAt: { type: Date, default: null },
  },
  { _id: false }
);

const dependencyVerificationSchema = new mongoose.Schema(
  {
    serviceName: { type: String, required: true, trim: true, maxlength: 120 },
    status: { type: String, enum: DEP_VERIFICATION_STATUSES, required: true },
    note: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { _id: false }
);

const documentationSchema = new mongoose.Schema(
  {
    summary: { type: String, default: '' },        // what happened
    actionsLog: { type: String, default: '' },     // what the team did
    lessonsLearned: { type: String, default: '' }, // what to fix next
  },
  { _id: false }
);

const scoreCategorySchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
    maxPoints: { type: Number, required: true },
    points: { type: Number, required: true },
    awarded: { type: [String], default: [] },  // why points were given
    deducted: { type: [String], default: [] }, // why points were lost
  },
  { _id: false }
);

const checklistStepSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 200 },
    completed: { type: Boolean, default: false }, // kept in sync with status below
    // a step can be marked completed OR failed (failed counts as not done)
    status: { type: String, enum: STEP_STATUSES, default: 'pending' },
  },
  { _id: false }
);

const recoveryDrillSchema = new mongoose.Schema(
  {
    simulationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Simulation',
      required: [true, 'simulationId is required'],
    },
    // scenario snapshot from the simulation (null on older records)
    failureType: { type: String, enum: FAILURE_TYPES, default: null },
    // 'template' = generated from the scenario catalog, 'custom' = user-supplied
    checklistSource: { type: String, enum: ['template', 'custom'], default: 'template' },
    // SAFETY MARKER: drills run against simulated outages; no real
    // AWS / production resource is ever stopped by RESTOREX.
    environment: { type: String, enum: ['simulated'], default: 'simulated' },
    checklistSteps: { type: [checklistStepSchema], default: [] },
    actualRecoveryTime: { type: Number, min: 0, default: null },   // minutes
    // wall-clock time between startedAt and completedAt, computed on completion
    elapsedMinutes: { type: Number, min: 0, default: null },
    estimatedDataLoss: { type: Number, min: 0, default: null },    // simulated minutes of data lost
    rto: { type: Number, required: true },   // snapshot from failed service
    rpo: { type: Number, required: true },   // snapshot from failed service
    // what actually happened, as recorded by the team (score input —
    // never filled in automatically, so a missing block scores 0)
    recoveryEvidence: {
      backupVerification: { type: backupVerificationSchema, default: undefined },
      dependencyVerifications: { type: [dependencyVerificationSchema], default: [] },
      documentation: { type: documentationSchema, default: undefined },
    },
    // official 0-100 score (transparent rubric, utils/recoveryScore.js);
    // null until the drill reaches a terminal status
    readinessScore: { type: Number, min: 0, max: 100, default: null },
    // full explanation of readinessScore: per-category points + reasons,
    // RTO/RPO Passed/Failed verdicts, provisional flag, version
    scoreBreakdown: {
      type: new mongoose.Schema(
        {
          version: { type: Number, required: true },
          maxTotal: { type: Number, default: 100 },
          total: { type: Number, required: true, min: 0, max: 100 },
          drillStatus: { type: String, required: true },
          drillComplete: { type: Boolean, default: false },
          provisional: { type: Boolean, default: false },
          missingEvidence: { type: [String], default: [] },
          categories: { type: [scoreCategorySchema], default: [] },
          rto: { result: { type: String, enum: ['Passed', 'Failed', 'Not recorded'], required: true } },
          rpo: { result: { type: String, enum: ['Passed', 'Failed', 'Not recorded'], required: true } },
          computedAt: { type: Date, default: Date.now },
        },
        { _id: false }
      ),
      default: null,
    },
    status: { type: String, enum: DRILL_STATUSES, default: 'in_progress' },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

recoveryDrillSchema.index({ simulationId: 1, status: 1 });

module.exports = mongoose.model('RecoveryDrill', recoveryDrillSchema);
module.exports.DRILL_STATUSES = DRILL_STATUSES;
module.exports.STEP_STATUSES = STEP_STATUSES;
module.exports.DEP_VERIFICATION_STATUSES = DEP_VERIFICATION_STATUSES;
