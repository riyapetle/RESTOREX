/** routes/analytics.routes.js — /api/analytics (read-only aggregates) */
const { Router } = require('express');
const { getOverview, getReadiness } = require('../controllers/analytics.controller');

const router = Router();

router.get('/overview', getOverview);
router.get('/readiness', getReadiness);

module.exports = router;
