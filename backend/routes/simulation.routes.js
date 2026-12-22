/** routes/simulation.routes.js — /api/simulations */
const { Router } = require('express');
const { body, param, query } = require('express-validator');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const { FAILURE_TYPES } = require('../utils/failureScenarios');
const {
  runSimulation, listSimulations, getSimulation, getImpact, deleteSimulation, getScenarios,
} = require('../controllers/simulation.controller');

const router = Router();

const idRule = [param('id').isMongoId().withMessage('Simulation id must be a valid ObjectId')];

router.get('/', validate([query('failedServiceId').optional().isMongoId()]), listSimulations);

router.post('/', authenticate, authorize('engineer', 'admin'), validate([
  body('failedServiceId').isMongoId().withMessage('failedServiceId must be a valid ObjectId'),
  body('scenarioName').trim().isLength({ min: 3, max: 120 })
    .withMessage('scenarioName must be 3–120 characters'),
  body('failureType').optional().isIn(FAILURE_TYPES)
    .withMessage(`failureType must be one of: ${FAILURE_TYPES.join(', ')}`),
]), runSimulation);

// static path — must stay above /:id so it is not read as an ObjectId
router.get('/scenarios', getScenarios);

router.get('/:id', validate(idRule), getSimulation);
router.get('/:id/impact', validate(idRule), getImpact);
router.delete('/:id', authenticate, authorize('admin'), validate(idRule), deleteSimulation);

module.exports = router;
