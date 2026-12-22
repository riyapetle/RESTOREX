/**
 * routes/index.js — route registry. One line per feature router,
 * all mounted under /api by app.js.
 */
const { Router } = require('express');
const healthRoutes = require('./health.routes');
const authRoutes = require('./auth.routes');
const serviceRoutes = require('./service.routes');
const dependencyRoutes = require('./dependency.routes');
const simulationRoutes = require('./simulation.routes');
const drillRoutes = require('./drill.routes');
const analyticsRoutes = require('./analytics.routes');

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/services', serviceRoutes);
router.use('/dependencies', dependencyRoutes);
router.use('/simulations', simulationRoutes);
router.use('/drills', drillRoutes);
router.use('/analytics', analyticsRoutes);

module.exports = router;
