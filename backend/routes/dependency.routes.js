/** routes/dependency.routes.js — /api/dependencies */
const { Router } = require('express');
const { body, query, param } = require('express-validator');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const {
  listDependencies, getGraph, createDependency, deleteDependency,
} = require('../controllers/dependency.controller');

const router = Router();

const idRule = [param('id').isMongoId().withMessage('Dependency id must be a valid ObjectId')];
const serviceIdRule = [query('serviceId').optional().isMongoId()
  .withMessage('serviceId must be a valid ObjectId')];

router.get('/', validate(serviceIdRule), listDependencies);
router.get('/graph', getGraph);

router.post('/', authenticate, authorize('engineer', 'admin'), validate([
  body('sourceServiceId').isMongoId().withMessage('sourceServiceId must be a valid ObjectId'),
  body('dependsOnServiceId').isMongoId().withMessage('dependsOnServiceId must be a valid ObjectId'),
]), createDependency);

router.delete('/:id', authenticate, authorize('engineer', 'admin'), validate(idRule), deleteDependency);

module.exports = router;
