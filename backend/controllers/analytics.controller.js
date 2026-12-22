/**
 * controllers/analytics.controller.js — read-only aggregates computed
 * live from the collections (no cached numbers, no invented data).
 */
const asyncHandler = require('../utils/asyncHandler');
const Service = require('../models/Service');
const Dependency = require('../models/Dependency');
const Simulation = require('../models/Simulation');
const RecoveryDrill = require('../models/RecoveryDrill');

// GET /api/analytics/overview
exports.getOverview = asyncHandler(async (req, res) => {
  const [statusCounts, typeCounts, objectives, totalDependencies,
    simulationCount, drillStatusCounts, scoreAgg, isolated] = await Promise.all([
    Service.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Service.aggregate([{ $group: { _id: '$type', count: { $sum: 1 } } }]),
    Service.aggregate([{
      $group: { _id: null, avgRto: { $avg: '$rto' }, avgRpo: { $avg: '$rpo' }, total: { $sum: 1 } },
    }]),
    Dependency.countDocuments(),
    Simulation.countDocuments(),
    RecoveryDrill.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    RecoveryDrill.aggregate([
      { $match: { readinessScore: { $type: 'number' } } },
      { $group: { _id: null, avgScore: { $avg: '$readinessScore' }, count: { $sum: 1 } } },
    ]),
    // services with no dependency edges at all
    (async () => {
      const [services, deps] = await Promise.all([Service.find().select('_id'), Dependency.find()]);
      const linked = new Set();
      for (const d of deps) {
        linked.add(String(d.sourceServiceId));
        linked.add(String(d.dependsOnServiceId));
      }
      return services.filter((s) => !linked.has(String(s._id))).length;
    })(),
  ]);

  const toMap = (rows) => Object.fromEntries(rows.map((r) => [r._id, r.count]));
  const obj = objectives[0] || { avgRto: null, avgRpo: null, total: 0 };

  res.status(200).json({
    services: {
      total: obj.total,
      byStatus: toMap(statusCounts),
      byType: toMap(typeCounts),
      isolatedCount: isolated,
      avgRtoMinutes: obj.avgRto === null ? null : Math.round(obj.avgRto),
      avgRpoMinutes: obj.avgRpo === null ? null : Math.round(obj.avgRpo),
    },
    dependencies: { total: totalDependencies },
    simulations: { total: simulationCount },
    drills: {
      byStatus: toMap(drillStatusCounts),
      completedWithScore: scoreAgg[0]?.count ?? 0,
      avgReadinessScore: scoreAgg[0] ? Math.round(scoreAgg[0].avgScore) : null,
    },
    generatedAt: new Date().toISOString(),
  });
});

// GET /api/analytics/readiness — per service, worst first
exports.getReadiness = asyncHandler(async (req, res) => {
  const [services, simulations, drills] = await Promise.all([
    Service.find().select('name type status rto rpo').lean(),
    Simulation.find().select('failedServiceId').lean(),
    RecoveryDrill.find().select('simulationId readinessScore status completedAt').lean(),
  ]);

  // map simulation → the service it failed, then attach scored drills
  const serviceOfSimulation = new Map(
    simulations.map((s) => [String(s._id), String(s.failedServiceId)])
  );
  const byService = new Map();
  for (const drill of drills) {
    if (typeof drill.readinessScore !== 'number') continue;
    const serviceId = serviceOfSimulation.get(String(drill.simulationId));
    if (!serviceId) continue;
    if (!byService.has(serviceId)) byService.set(serviceId, []);
    byService.get(serviceId).push(drill);
  }

  const rows = services.map((s) => {
    const scored = byService.get(String(s._id)) || [];
    const latest = scored.sort((a, b) => b.completedAt - a.completedAt)[0];
    return {
      serviceId: s._id,
      name: s.name,
      type: s.type,
      status: s.status,
      rto: s.rto,
      rpo: s.rpo,
      drillsScored: scored.length,
      avgReadinessScore: scored.length
        ? Math.round(scored.reduce((sum, d) => sum + d.readinessScore, 0) / scored.length)
        : null,
      lastDrillScore: latest ? latest.readinessScore : null,
      lastDrillAt: latest ? latest.completedAt : null,
    };
  });

  // untested services (score null) sort with the worst tested ones
  rows.sort((a, b) => (a.avgReadinessScore ?? -1) - (b.avgReadinessScore ?? -1));
  res.status(200).json({ count: rows.length, readiness: rows });
});
