/**
 * controllers/dependency.controller.js — the dependency graph.
 * Rejections enforced here: self-dependency (409), duplicate edge (409),
 * unknown service ids (404), and cycles (409) via graph reachability.
 * The unique compound index backs the duplicate check at DB level.
 */
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const Dependency = require('../models/Dependency');
const Service = require('../models/Service');
const { buildGraphs, wouldCreateCycle } = require('../utils/graph');

// GET /api/dependencies[?serviceId=]  (either side of the edge)
exports.listDependencies = asyncHandler(async (req, res) => {
  const filter = req.query.serviceId
    ? { $or: [{ sourceServiceId: req.query.serviceId }, { dependsOnServiceId: req.query.serviceId }] }
    : {};

  const dependencies = await Dependency.find(filter)
    .populate('sourceServiceId', 'name type status')
    .populate('dependsOnServiceId', 'name type status')
    .sort({ createdAt: 1 });

  res.status(200).json({ count: dependencies.length, dependencies });
});

// GET /api/dependencies/graph — nodes + edges, ready for a graph view
exports.getGraph = asyncHandler(async (req, res) => {
  const [services, dependencies] = await Promise.all([
    Service.find().select('name type status rto rpo'),
    Dependency.find(),
  ]);

  res.status(200).json({
    nodes: services,
    edges: dependencies.map((d) => ({
      sourceServiceId: d.sourceServiceId,
      dependsOnServiceId: d.dependsOnServiceId,
    })),
  });
});

// POST /api/dependencies  { sourceServiceId, dependsOnServiceId }
exports.createDependency = asyncHandler(async (req, res) => {
  const { sourceServiceId, dependsOnServiceId } = req.body;

  if (String(sourceServiceId) === String(dependsOnServiceId)) {
    throw new ApiError(409, 'A service cannot depend on itself');
  }

  const [source, target] = await Promise.all([
    Service.findById(sourceServiceId),
    Service.findById(dependsOnServiceId),
  ]);
  if (!source) throw new ApiError(404, `Source service not found: ${sourceServiceId}`);
  if (!target) throw new ApiError(404, `Service to depend on not found: ${dependsOnServiceId}`);

  const duplicate = await Dependency.findOne({ sourceServiceId, dependsOnServiceId });
  if (duplicate) {
    throw new ApiError(409, `${source.name} already depends on ${target.name}`);
  }

  const allDeps = await Dependency.find().lean();
  const { dependsOn } = buildGraphs(allDeps);
  if (wouldCreateCycle(dependsOn, sourceServiceId, dependsOnServiceId)) {
    throw new ApiError(
      409,
      `Adding ${source.name} → ${target.name} would create a circular dependency`
    );
  }

  const dependency = await Dependency.create({ sourceServiceId, dependsOnServiceId });
  const populated = await dependency.populate([
    { path: 'sourceServiceId', select: 'name type status' },
    { path: 'dependsOnServiceId', select: 'name type status' },
  ]);

  res.status(201).json({ dependency: populated });
});

// DELETE /api/dependencies/:id
exports.deleteDependency = asyncHandler(async (req, res) => {
  const dependency = await Dependency.findByIdAndDelete(req.params.id);
  if (!dependency) throw new ApiError(404, 'Dependency not found');
  res.status(204).send();
});
