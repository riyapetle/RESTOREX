/** routes/auth.routes.js — /api/auth (register, login, me) */
const { Router } = require('express');
const { body } = require('express-validator');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { register, login, me } = require('../controllers/auth.controller');

const router = Router();

const credentialRules = [
  body('email').isEmail().withMessage('A valid email is required').normalizeEmail(),
  body('password').isLength({ min: 8, max: 128 }).withMessage('Password must be 8–128 characters'),
];

router.post('/register', validate([...credentialRules,
  body('name').trim().isLength({ min: 2, max: 60 }).withMessage('Name must be 2–60 characters'),
]), register);

router.post('/login', validate(credentialRules), login);

router.get('/me', authenticate, me);

module.exports = router;
