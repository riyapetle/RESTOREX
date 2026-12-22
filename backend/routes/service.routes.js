/**
 * routes/service.routes.js — /api/services CRUD.
 * Reads: any signed-in state (public for now). Writes: engineer/admin.
 * Delete: admin only. All ids validated as ObjectIds.
 */
const { Router } = require('express');
const { body, param, query } = require('express-validator');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const { SERVICE_TYPES, SERVICE_STATUSES } = require('../models/Service');
const {
  listServices, getService, createService, updateService, deleteService,
} = require('../controllers/service.controller');

const router = Router();

const idRule = [param('id').isMongoId().withMessage('Service id must be a valid ObjectId')];

const writeRules = [
  body('name').optional({ notEmpty: false }).trim().isLength({ min: 2, max: 80 })
    .withMessage('Name must be 2–80 characters'),
  body('type').optional().isIn(SERVICE_TYPES)
    .withMessage(`type must be one of: ${SERVICE_TYPES.join(', ')}`),
  body('status').optional().isIn(SERVICE_STATUSES)
    .withMessage(`status must be one of: ${SERVICE_STATUSES.join(', ')}`),
  body('rto').optional().isFloat({ min: 0, max: 10080 })
    .withMessage('rto must be 0–10080 minutes'),
  body('rpo').optional().isFloat({ min: 0, max: 10080 })
    .withMessage('rpo must be 0–10080 minutes'),
  body('description').optional().isLength({ max: 500 }).withMessage('description max 500 chars'),
];

const createRules = [
  body('name').exists().withMessage('name is required'),
  body('type').exists().withMessage('type is required'),
  body('rto').exists().withMessage('rto is required'),
  body('rpo').exists().withMessage('rpo is required'),
  ...writeRules,
];

router.get('/', validate([
  query('status').optional().isIn(SERVICE_STATUSES),
  query('type').optional().isIn(SERVICE_TYPES),
]), listServices);

router.get('/:id', validate(idRule), getService);

router.post('/', authenticate, authorize('engineer', 'admin'), validate(createRules), createService);

router.patch('/:id', authenticate, authorize('engineer', 'admin'),
  validate([...idRule, ...writeRules]), updateService);

router.delete('/:id', authenticate, authorize('admin'), validate(idRule), deleteService);

module.exports = router;
