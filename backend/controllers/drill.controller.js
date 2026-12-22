/**
 * controllers/drill.controller.js — recovery drills.
 * Lifecycle: POST /api/drills starts a drill from a completed simulation
 * (snapshots its RTO/RPO and generates the scenario checklist) →
 * PATCH /:id/checklist marks steps completed/failed → PATCH /:id/evidence
 * records what was actually verified (backup restore, dependency checks,
 * documentation) → POST /:id/complete records recovery time + simulated
 * data loss and computes the transparent Recovery Readiness Score →
 * GET /:id/score returns the stored/official breakdown (with per-category
 * reasons and RTO/RPO Passed-or-Failed verdicts) → GET /:id/report renders
 * the recovery report. Scores are computed ONLY from saved data: missing
 * evidence scores 0 with a reason, never a guessed number.
 * Everything is a controlled SIMULATION: RESTOREX never touches real
 * AWS / production resources, and every drill record says so.
 */
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const RecoveryDrill = require('../models/RecoveryDrill');
const Simulation = require('../models/Simulation');
const Service = require('../models/Service');
const { compareObjective } = require('../utils/readiness');
const { scoreRecoveryReadiness, SCORE_VERSION } = require('../utils/recoveryScore');
const { getScenario, checklistFor } = require('../utils/failureScenarios');

/**
 * Build the plain (mongoose-free) input for scoreRecoveryReadiness from a
 * drill document + its simulation. affectedServices is null when the
 * simulation record is gone — the scorer must then withhold the dependency
 * points instead of assuming there was nothing to verify.
 */
function buildScoreInput(drill, simulation) {
  const ev = drill.recoveryEvidence || {};
  return {
    status: drill.status,
    rto: drill.rto,
    rpo: drill.rpo,
    actualRecoveryTime: drill.actualRecoveryTime ?? null,
    estimatedDataLoss: drill.estimatedDataLoss ?? null,
    checklistSteps: drill.checklistSteps,
    evidence: {
      backupVerification: ev.backupVerification ?? null,
      dependencyVerifications: ev.dependencyVerifications || [],
      documentation: ev.documentation ?? null,
    },
    affectedServices: simulation
      ? (simulation.affectedServices || []).map((a) => a.name)
      : null,
  };
}

/** Recompute the score and store it on the drill (official once terminal). */
async function applyScore(drill) {
  const simulation = await Simulation.findById(drill.simulationId)
    .select('affectedServices.name').lean();
  const breakdown = scoreRecoveryReadiness(buildScoreInput(drill, simulation));
  drill.scoreBreakdown = { ...breakdown, computedAt: new Date() };
  // only a finished drill gets an official 0-100 score; an in-progress
  // drill keeps readinessScore null so averages never mix in provisional data
  drill.readinessScore = breakdown.drillComplete ? breakdown.total : null;
  await drill.save();
  return breakdown;
}

const GENERIC_CHECKLIST = [
  'Detect and confirm the outage',
  'Notify on-call owners and stakeholders',
  'Provision replacement infrastructure',
  'Restore data from latest backup',
  'Restart services and verify health checks',
  'Reconnect traffic and monitor for regressions',
];

// POST /api/drills  { simulationId, checklistSteps? }
exports.startDrill = asyncHandler(async (req, res) => {
  const { simulationId, checklistSteps } = req.body;

  const simulation = await Simulation.findById(simulationId);
  if (!simulation) throw new ApiError(404, 'Simulation not found');
  if (simulation.status !== 'completed') {
    throw new ApiError(409, 'Only completed simulations can be drilled');
  }

  const failedService = await Service.findById(simulation.failedServiceId);
  if (!failedService) throw new ApiError(409, 'The failed service was deleted — cannot drill it');

  // predefined checklist generated from the simulation's failure scenario,
  // unless the user supplies their own labels
  const custom = Array.isArray(checklistSteps) && checklistSteps.length > 0;
  const labels = custom
    ? checklistSteps
    : checklistFor(simulation.failureType) || GENERIC_CHECKLIST;

  const drill = await RecoveryDrill.create({
    simulationId: simulation._id,
    failureType: simulation.failureType || null,
    checklistSource: custom ? 'custom' : 'template',
    checklistSteps: labels.map((label) => ({ label, completed: false, status: 'pending' })),
    rto: failedService.rto,
    rpo: failedService.rpo,
    status: 'in_progress',
    startedAt: new Date(),
  });

  res.status(201).json({ drill });
});

// GET /api/drills[?status=]
exports.listDrills = asyncHandler(async (req, res) => {
  const filter = req.query.status ? { status: req.query.status } : {};
  const drills = await RecoveryDrill.find(filter)
    .populate({
      path: 'simulationId',
      select: 'scenarioName failedServiceId',
      populate: { path: 'failedServiceId', select: 'name' },
    })
    .sort({ startedAt: -1 })
    .limit(200);
  res.status(200).json({ count: drills.length, drills });
});

// GET /api/drills/:id
exports.getDrill = asyncHandler(async (req, res) => {
  const drill = await RecoveryDrill.findById(req.params.id).populate('simulationId');
  if (!drill) throw new ApiError(404, 'Drill not found');
  res.status(200).json({ drill });
});

// PATCH /api/drills/:id/checklist  { checklistSteps: [{label, status?|completed?}] }
exports.updateChecklist = asyncHandler(async (req, res) => {
  const drill = await RecoveryDrill.findById(req.params.id);
  if (!drill) throw new ApiError(404, 'Drill not found');
  if (drill.status !== 'in_progress') {
    throw new ApiError(409, `Cannot edit checklist of a "${drill.status}" drill`);
  }

  // normalise: a step may arrive with status (pending|completed|failed)
  // or the legacy boolean completed; the stored doc keeps both in sync
  drill.checklistSteps = req.body.checklistSteps.map((s) => {
    const status = s.status || (s.completed === true ? 'completed'
      : s.completed === false ? 'pending' : null);
    if (!status) {
      throw new ApiError(400, `Step "${s.label}" needs a status or completed flag`);
    }
    return { label: s.label, status, completed: status === 'completed' };
  });
  await drill.save();
  res.status(200).json({ drill });
});

// POST /api/drills/:id/complete  { estimatedDataLoss, actualRecoveryTime? }
// actualRecoveryTime defaults to the measured wall-clock duration of the
// drill (startedAt → now); pass it to record an exercise-run figure instead.
exports.completeDrill = asyncHandler(async (req, res) => {
  const drill = await RecoveryDrill.findById(req.params.id);
  if (!drill) throw new ApiError(404, 'Drill not found');
  if (drill.status !== 'in_progress') {
    throw new ApiError(409, `Drill is already "${drill.status}"`);
  }

  const completedAt = new Date();
  const elapsedMinutes = Math.max(0, (completedAt - drill.startedAt) / 60000);
  drill.elapsedMinutes = Math.round(elapsedMinutes * 100) / 100;

  const { estimatedDataLoss } = req.body;
  drill.estimatedDataLoss = estimatedDataLoss;
  drill.actualRecoveryTime = req.body.actualRecoveryTime !== undefined
    ? req.body.actualRecoveryTime
    : drill.elapsedMinutes;

  drill.completedAt = completedAt;
  // A drill that needed more than double the RTO is a failure, whatever
  // the rubric total says — the platform must not report it as OK.
  drill.status = drill.actualRecoveryTime > drill.rto * 2 ? 'failed' : 'completed';
  // status is final now → compute the official score from saved data
  await applyScore(drill);

  res.status(200).json({ drill });
});

// PATCH /api/drills/:id/evidence  { backupVerification?, dependencyVerifications?, documentation? }
// Records what the team ACTUALLY verified. Points only follow this saved
// evidence — the scorer never assumes a backup was restored or a dependent
// service was checked. Allowed while in progress and after completion (late
// verifications can be recorded), and it recomputes the stored score.
exports.updateRecoveryEvidence = asyncHandler(async (req, res) => {
  const drill = await RecoveryDrill.findById(req.params.id);
  if (!drill) throw new ApiError(404, 'Drill not found');

  const { backupVerification, dependencyVerifications, documentation } = req.body;
  if (backupVerification === undefined && dependencyVerifications === undefined
    && documentation === undefined) {
    throw new ApiError(400,
      'Provide at least one of: backupVerification, dependencyVerifications, documentation');
  }

  if (backupVerification !== undefined) {
    drill.recoveryEvidence.backupVerification = {
      restored: backupVerification.restored === true,
      backupRef: backupVerification.backupRef || '',
      integrityVerified: backupVerification.integrityVerified === true,
      verifiedAt: new Date(),
    };
  }
  if (dependencyVerifications !== undefined) {
    // full replacement — the array is the complete verification record
    drill.recoveryEvidence.dependencyVerifications = dependencyVerifications.map((v) => ({
      serviceName: v.serviceName, status: v.status, note: v.note || '',
    }));
  }
  if (documentation !== undefined) {
    const prev = drill.recoveryEvidence.documentation;
    drill.recoveryEvidence.documentation = {
      summary: documentation.summary !== undefined ? documentation.summary : (prev ? prev.summary : ''),
      actionsLog: documentation.actionsLog !== undefined ? documentation.actionsLog : (prev ? prev.actionsLog : ''),
      lessonsLearned: documentation.lessonsLearned !== undefined
        ? documentation.lessonsLearned : (prev ? prev.lessonsLearned : ''),
    };
  }

  const breakdown = await applyScore(drill); // persists score + breakdown
  res.status(200).json({ drill, score: breakdown });
});

// GET /api/drills/:id/score — the transparent breakdown (points per category,
// reasons for every award and deduction, RTO/RPO Passed/Failed). Finished
// drills scored before this rubric existed are back-filled on first read.
exports.getDrillScore = asyncHandler(async (req, res) => {
  const drill = await RecoveryDrill.findById(req.params.id);
  if (!drill) throw new ApiError(404, 'Drill not found');

  const simulation = await Simulation.findById(drill.simulationId)
    .select('affectedServices.name').lean();
  const score = scoreRecoveryReadiness(buildScoreInput(drill, simulation));
  if (score.drillComplete) {
    const stored = drill.scoreBreakdown;
    // official scores are stored; back-fill or refresh drills scored
    // before this rubric (or whose stored total no longer matches)
    if (!stored || stored.version !== SCORE_VERSION || stored.total !== score.total) {
      await applyScore(drill);
    }
  }
  res.status(200).json({
    drillId: drill._id,
    score,
    note: 'SIMULATED drill — score reflects the drill exercise data saved in RESTOREX, not a production recovery.',
  });
});

// GET /api/drills/:id/report — recovery report, clearly marked simulated
exports.getDrillReport = asyncHandler(async (req, res) => {
  const drill = await RecoveryDrill.findById(req.params.id)
    .populate({
      path: 'simulationId',
      select: 'scenarioName failureType environment summary affectedServices failedServiceId',
      populate: { path: 'failedServiceId', select: 'name type rto rpo' },
    });
  if (!drill) throw new ApiError(404, 'Drill not found');
  if (!drill.completedAt) {
    throw new ApiError(409, 'Drill is still in progress — complete it to generate the report');
  }

  const simulation = drill.simulationId;
  const failedService = simulation ? simulation.failedServiceId : null;
  const scenario = getScenario(drill.failureType);
  // recomputed from saved data so the report's category scores can never
  // drift from the totals shown on it
  const score = scoreRecoveryReadiness(buildScoreInput(drill, simulation));

  const steps = drill.checklistSteps;
  const completed = steps.filter((s) => s.status === 'completed' || s.completed).length;
  const failed = steps.filter((s) => s.status === 'failed').length;

  const rto = compareObjective(drill.rto, drill.actualRecoveryTime);
  const rpo = compareObjective(drill.rpo, drill.estimatedDataLoss);

  const objectivesMet = drill.status !== 'failed' && rto.within && rpo.within;
  const verdict = drill.status === 'failed' ? 'OBJECTIVES MISSED'
    : objectivesMet ? 'OBJECTIVES MET' : 'PARTIAL — REVIEW NEEDED';

  res.status(200).json({
    report: {
      title: `Recovery drill report — ${failedService ? failedService.name : 'deleted service'}`
        + `${scenario ? ` · ${scenario.label}` : ''}`,
      environment: 'simulated',
      disclaimer: 'SIMULATED RESULT. This drill was run against a controlled software simulation '
        + 'in RESTOREX. No real AWS or production infrastructure was stopped, restarted or '
        + 'modified. The figures below describe the drill exercise only and must not be '
        + 'reported as an actual production recovery.',
      drillId: drill._id,
      status: drill.status,
      readinessScore: score.total, // /100, transparent rubric (utils/recoveryScore.js)
      readinessScoreBreakdown: score, // per-category points + why each was awarded/deducted
      objectives: {
        rto: score.rto.result, // 'Passed' | 'Failed' | 'Not recorded'
        rpo: score.rpo.result,
      },
      verdict,
      service: failedService
        ? { id: failedService._id, name: failedService.name, type: failedService.type }
        : null,
      scenario: drill.failureType
        ? { failureType: drill.failureType, label: scenario ? scenario.label : null }
        : null,
      simulation: simulation
        ? {
            id: simulation._id,
            scenarioName: simulation.scenarioName,
            totalAffected: simulation.summary.totalAffected,
            severity: simulation.summary.severity,
          }
        : null,
      checklist: {
        source: drill.checklistSource,
        total: steps.length,
        completed,
        failed,
        pending: steps.length - completed - failed,
        steps: steps.map((s) => ({
          label: s.label,
          status: s.status || (s.completed ? 'completed' : 'pending'),
        })),
      },
      recovery: {
        startedAt: drill.startedAt,
        completedAt: drill.completedAt,
        elapsedMinutes: drill.elapsedMinutes,
        actualRecoveryTimeMinutes: drill.actualRecoveryTime,
        rtoMinutes: drill.rto,
        rto: rto, // { target, actual, within, delta }
      },
      dataLoss: {
        simulatedDataLossMinutes: drill.estimatedDataLoss,
        rpoMinutes: drill.rpo,
        rpo: rpo,
      },
    },
  });
});

// DELETE /api/drills/:id  (admin)
exports.deleteDrill = asyncHandler(async (req, res) => {
  const drill = await RecoveryDrill.findByIdAndDelete(req.params.id);
  if (!drill) throw new ApiError(404, 'Drill not found');
  res.status(204).send();
});
