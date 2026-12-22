/**
 * controllers/service.controller.js — full CRUD for infrastructure
 * services. Reads are open; writes/deletes are guarded by role in the
 * routes file. Duplicate names surface as 409 through the unique index.
 */
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const Service = require('../models/Service');
const Dependency = require('../models/Dependency');

/**
 * Escape regex metacharacters so a search term is matched as literal text.
 * Without this, "(" made Mongo throw (HTTP 500) and terms like ".*" or
 * "(a+)+" acted as patterns — matching unintended rows or stalling the server.
 */
function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// GET /api/services?status=&type=&search=
exports.listServices = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.type) filter.type = req.query.type;
  if (req.query.search) filter.name = { $regex: escapeRegex(req.query.search), $options: 'i' };

  const services = await Service.find(filter).sort({ name: 1 });
  res.status(200).json({ count: services.length, services });
});

// GET /api/services/:id
exports.getService = asyncHandler(async (req, res) => {
  const service = await Service.findById(req.params.id);
  if (!service) throw new ApiError(404, 'Service not found');

  const [dependsOn, dependents] = await Promise.all([
    Dependency.find({ sourceServiceId: service._id }).populate('dependsOnServiceId', 'name type status'),
    Dependency.find({ dependsOnServiceId: service._id }).populate('sourceServiceId', 'name type status'),
  ]);

  res.status(200).json({
    service,
    dependsOn: dependsOn.map((d) => d.dependsOnServiceId),
    dependents: dependents.map((d) => d.sourceServiceId),
  });
});

// POST /api/services  { name, type, rto, rpo, status?, description? }
exports.createService = asyncHandler(async (req, res) => {
  const { name, type, status, rto, rpo, description } = req.body;
  const service = await Service.create({ name, type, status, rto, rpo, description });
  res.status(201).json({ service });
});

// PATCH /api/services/:id  (partial update, at least one field required)
exports.updateService = asyncHandler(async (req, res) => {
  const allowed = ['name', 'type', 'status', 'rto', 'rpo', 'description'];
  const updates = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) updates[key] = req.body[key];
  }
  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, 'Provide at least one field to update: ' + allowed.join(', '));
  }

  const service = await Service.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true, // enforce schema rules on update too
  });
  if (!service) throw new ApiError(404, 'Service not found');
  res.status(200).json({ service });
});

// DELETE /api/services/:id  (blocked while dependencies still reference it)
exports.deleteService = asyncHandler(async (req, res) => {
  const service = await Service.findById(req.params.id);
  if (!service) throw new ApiError(404, 'Service not found');

  const linked = await Dependency.countDocuments({
    $or: [{ sourceServiceId: service._id }, { dependsOnServiceId: service._id }],
  });
  if (linked > 0) {
    throw new ApiError(
      409,
      `Service is used by ${linked} dependency link(s) — delete those first (GET /api/dependencies?serviceId=:id)`
    );
  }

  await service.deleteOne();
  res.status(204).send();
});
