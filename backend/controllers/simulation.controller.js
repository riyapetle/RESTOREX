/**
 * controllers/simulation.controller.js — failure simulations + impact analysis.
 * POST runs the blast-radius analysis immediately (real graph traversal
 * over Dependency documents) and stores the result as a snapshot.
 */
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const Simulation = require('../models/Simulation');
const Service = require('../models/Service');
const Dependency = require('../models/Dependency');
const { buildGraphs, analyzeImpact, computeSeverity } = require('../utils/graph');
const {
  defaultFailureTypeFor, getScenario, listScenarios,
} = require('../utils/failureScenarios');

// GET /api/simulations/scenarios — the predefined scenario catalog for UIs
exports.getScenarios = asyncHandler(async (req, res) => {
  res.status(200).json({
    note: 'Controlled software simulations only — RESTOREX never stops or modifies real AWS / production resources.',
    scenarios: listScenarios(),
  });
});

// snapshot helper: BFS entry → stored/doc affected-service record
function toSnapshot(entry, byId) {
  const s = byId.get(entry.id);
  if (!s) return null; // edge pointed at a deleted service — skip it
  return {
    serviceId: s._id, name: s.name, type: s.type, rto: s.rto, rpo: s.rpo,
    depth: entry.depth, path: entry.path,
  };
}

// POST /api/simulations  { failedServiceId, scenarioName }
exports.runSimulation = asyncHandler(async (req, res) => {
  const { failedServiceId, scenarioName, failureType } = req.body;

  const failedService = await Service.findById(failedServiceId);
  if (!failedService) throw new ApiError(404, 'failedServiceId does not match any service');

  // user picks a scenario, or we derive it from the failed service's type
  const effectiveType = failureType
    || defaultFailureTypeFor(failedService.type)
    || 'application_service_failure';
  const scenario = getScenario(effectiveType);

  const [allServices, allDeps] = await Promise.all([
    Service.find().lean(),
    Dependency.find().lean(),
  ]);

  const byId = new Map(allServices.map((s) => [String(s._id), s]));
  // drop dangling edges so a deleted service can never break the traversal
  const liveDeps = allDeps.filter(
    (d) => byId.has(String(d.sourceServiceId)) && byId.has(String(d.dependsOnServiceId))
  );
  const { dependents } = buildGraphs(liveDeps);
  const { direct, indirect, total, maxDepth, severity } = analyzeImpact(
    dependents, String(failedService._id)
  );

  const directlyAffected = direct.map((e) => toSnapshot(e, byId)).filter(Boolean);
  const indirectlyAffected = indirect.map((e) => toSnapshot(e, byId)).filter(Boolean);

  const simulation = await Simulation.create({
    failedServiceId,
    scenarioName,
    failureType: effectiveType,
    environment: 'simulated',
    status: 'completed',
    affectedServices: [...directlyAffected, ...indirectlyAffected],
    summary: {
      totalAffected: total,
      directCount: directlyAffected.length,
      indirectCount: indirectlyAffected.length,
      maxDepth,
      severity,
    },
  });

  res.status(201).json({
    simulation,
    impact: {
      environment: 'simulated',
      note: 'Controlled software simulation only — no real AWS / production resources were affected.',
      failedService: {
        id: failedService._id, name: failedService.name,
        type: failedService.type, rto: failedService.rto, rpo: failedService.rpo,
      },
      failureType: effectiveType,
      scenario: { label: scenario.label, description: scenario.description },
      directlyAffected,
      indirectlyAffected,
      totalAffected: total,
      maxDepth,
      severity,
    },
  });
});

// GET /api/simulations[?failedServiceId=]
exports.listSimulations = asyncHandler(async (req, res) => {
  const filter = req.query.failedServiceId ? { failedServiceId: req.query.failedServiceId } : {};
  const simulations = await Simulation.find(filter)
    .populate('failedServiceId', 'name type status')
    .sort({ createdAt: -1 })
    .limit(200);
  res.status(200).json({ count: simulations.length, simulations });
});

// GET /api/simulations/:id
exports.getSimulation = asyncHandler(async (req, res) => {
  const simulation = await Simulation.findById(req.params.id)
    .populate('failedServiceId', 'name type status rto rpo');
  if (!simulation) throw new ApiError(404, 'Simulation not found');
  res.status(200).json({ simulation });
});

// GET /api/simulations/:id/impact — analysis derived from the snapshot
exports.getImpact = asyncHandler(async (req, res) => {
  const simulation = await Simulation.findById(req.params.id)
    .populate('failedServiceId', 'name type status rto rpo');
  if (!simulation) throw new ApiError(404, 'Simulation not found');
  if (simulation.status !== 'completed') {
    throw new ApiError(409, `Simulation is "${simulation.status}", not completed: ${simulation.error}`);
  }
  if (!simulation.failedServiceId) {
    throw new ApiError(409, 'The failed service was deleted — impact data is no longer complete');
  }

  const affected = simulation.affectedServices;
  const affectedByDepth = affected.reduce((acc, a) => {
    acc[a.depth] = (acc[a.depth] || 0) + 1;
    return acc;
  }, {});

  // direct = depended on the failed service directly (depth 1);
  // indirect = reached through another victim (depth ≥ 2)
  const directlyAffected = affected.filter((a) => a.depth === 1);
  const indirectlyAffected = affected.filter((a) => a.depth > 1);
  const maxDepth = affected.reduce((max, a) => Math.max(max, a.depth), 0);
  const severity = computeSeverity(affected.length, maxDepth);

  // Worst-case recovery: the longest RTO among everything knocked out
  // (the failed service must also actually be recovered).
  const rtos = [...affected.map((a) => a.rto), simulation.failedServiceId.rto];

  const scenario = simulation.failureType ? getScenario(simulation.failureType) : null;

  res.status(200).json({
    simulationId: simulation._id,
    scenarioName: simulation.scenarioName,
    failedService: simulation.failedServiceId,
    impact: {
      environment: simulation.environment || 'simulated',
      note: 'Controlled software simulation only — no real AWS / production resources were affected.',
      failureType: simulation.failureType,
      scenarioLabel: scenario ? scenario.label : null,
      totalAffected: affected.length,
      directCount: directlyAffected.length,
      indirectCount: indirectlyAffected.length,
      maxDepth,
      severity,
      affectedByDepth,
      worstCaseRtoMinutes: Math.max(...rtos),
      servicesOver24hRto: rtos.filter((r) => r > 1440).length,
    },
    directlyAffected,
    indirectlyAffected,
    affectedServices: affected,
  });
});

// DELETE /api/simulations/:id  (admin — keeps history tidy)
exports.deleteSimulation = asyncHandler(async (req, res) => {
  const simulation = await Simulation.findById(req.params.id);
  if (!simulation) throw new ApiError(404, 'Simulation not found');

  const linkedDrills = await require('../models/RecoveryDrill').countDocuments({
    simulationId: simulation._id,
  });
  if (linkedDrills > 0) {
    throw new ApiError(409, `Simulation has ${linkedDrills} drill(s) recorded — delete those first`);
  }

  await simulation.deleteOne();
  res.status(204).send();
});
