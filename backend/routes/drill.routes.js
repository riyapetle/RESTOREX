/** routes/drill.routes.js — /api/drills (recovery drills) */
const { Router } = require('express');
const { body, param, query } = require('express-validator');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const { DRILL_STATUSES, STEP_STATUSES, DEP_VERIFICATION_STATUSES } = require('../models/RecoveryDrill');
const {
  startDrill, listDrills, getDrill, updateChecklist, completeDrill,
  updateRecoveryEvidence, getDrillScore, getDrillReport, deleteDrill,
} = require('../controllers/drill.controller');

const router = Router();

// every drill route needs a signed-in engineer/admin
router.use(authenticate, authorize('engineer', 'admin'));

const idRule = [param('id').isMongoId().withMessage('Drill id must be a valid ObjectId')];

router.get('/', validate([query('status').optional().isIn(DRILL_STATUSES)]), listDrills);

router.post('/', validate([
  body('simulationId').isMongoId().withMessage('simulationId must be a valid ObjectId'),
  body('checklistSteps').optional().isArray({ min: 1, max: 30 })
    .withMessage('checklistSteps must be an array of 1–30 strings'),
  body('checklistSteps.*').isString().trim().isLength({ min: 3, max: 200 })
    .withMessage('each checklist step must be a 3–200 character string'),
]), startDrill);

router.get('/:id', validate(idRule), getDrill);

router.patch('/:id/checklist', validate([...idRule,
  body('checklistSteps').isArray({ min: 1, max: 30 }).withMessage('checklistSteps must be 1–30 items'),
  body('checklistSteps.*.label').isString().trim().isLength({ min: 3, max: 200 })
    .withMessage('step label must be a 3–200 character string'),
  // a step is marked by status (preferred) or the legacy boolean
  body('checklistSteps.*.status').optional().isIn(STEP_STATUSES)
    .withMessage(`step status must be one of: ${STEP_STATUSES.join(', ')}`),
  body('checklistSteps.*.completed').optional().isBoolean()
    .withMessage('step completed must be true/false'),
]), updateChecklist);

// actualRecoveryTime is optional — omit it and the measured wall-clock
// duration of the drill (startedAt → completion) is used instead
router.post('/:id/complete', validate([...idRule,
  body('actualRecoveryTime').optional().isFloat({ min: 0, max: 43200 })
    .withMessage('actualRecoveryTime must be 0–43200 minutes'),
  body('estimatedDataLoss').isFloat({ min: 0, max: 43200 })
    .withMessage('estimatedDataLoss is required, 0–43200 minutes'),
]), completeDrill);

// record what was actually verified (backup restore, dependency checks,
// documentation) — the Recovery Readiness Score only follows this saved data
router.patch('/:id/evidence', validate([...idRule,
  body('backupVerification').optional().isObject().withMessage('backupVerification must be an object'),
  body('backupVerification.restored').optional().isBoolean()
    .withMessage('backupVerification.restored must be true/false'),
  body('backupVerification.backupRef').optional().isString().trim().isLength({ min: 0, max: 200 })
    .withMessage('backupVerification.backupRef must be a ≤200-character string'),
  body('backupVerification.integrityVerified').optional().isBoolean()
    .withMessage('backupVerification.integrityVerified must be true/false'),
  body('dependencyVerifications').optional().isArray({ max: 50 })
    .withMessage('dependencyVerifications must be an array of at most 50 items'),
  body('dependencyVerifications.*.serviceName').isString().trim().isLength({ min: 1, max: 120 })
    .withMessage('dependencyVerifications[].serviceName is required (≤120 chars)'),
  body('dependencyVerifications.*.status').isIn(DEP_VERIFICATION_STATUSES)
    .withMessage(`dependencyVerifications[].status must be one of: ${DEP_VERIFICATION_STATUSES.join(', ')}`),
  body('dependencyVerifications.*.note').optional().isString().trim().isLength({ max: 300 })
    .withMessage('dependencyVerifications[].note must be ≤300 characters'),
  body('documentation').optional().isObject().withMessage('documentation must be an object'),
  body('documentation.summary').optional().isString().isLength({ max: 4000 }),
  body('documentation.actionsLog').optional().isString().isLength({ max: 4000 }),
  body('documentation.lessonsLearned').optional().isString().isLength({ max: 4000 }),
]), updateRecoveryEvidence);

// transparent Recovery Readiness Score: categories out of 100 + reasons
// + RTO/RPO Passed/Failed verdicts
router.get('/:id/score', validate(idRule), getDrillScore);

router.get('/:id/report', validate(idRule), getDrillReport);

router.delete('/:id', authenticate, authorize('admin'), validate(idRule), deleteDrill);

module.exports = router;
