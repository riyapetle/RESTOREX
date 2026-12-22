/** routes/health.routes.js — GET /api/health */
const { Router } = require('express');
const { getHealth } = require('../controllers/health.controller');

const router = Router();
router.get('/', getHealth);

module.exports = router;
