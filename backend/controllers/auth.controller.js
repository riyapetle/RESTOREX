/**
 * controllers/auth.controller.js — register / login / me.
 * Passwords: bcrypt hash on register, bcrypt compare on login, the hash
 * is never sent to the client. Login failures use one generic 401 so
 * accounts can't be enumerated.
 */
const bcrypt = require('bcryptjs');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const User = require('../models/User');
const { signToken } = require('../utils/tokens');

const BCRYPT_ROUNDS = 10;

// POST /api/auth/register  { name, email, password, role? }
exports.register = asyncHandler(async (req, res) => {
  const { name, email, password, role } = req.body;

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) throw new ApiError(409, 'An account with this email already exists');

  const user = await User.create({
    name,
    email,
    passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
    // only admins may create admins; a non-admin asking for 'admin' is
    // downgraded, never granted. Self-registration defaults to engineer.
    role:
      role === 'admin' && req.user && req.user.role === 'admin'
        ? 'admin'
        : ['engineer', 'viewer'].includes(role) ? role : 'engineer',
  });

  res.status(201).json({ user: user.toJSON(), token: signToken(user) });
});

// POST /api/auth/login  { email, password }
exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  const ok = user && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) throw new ApiError(401, 'Invalid email or password');

  res.status(200).json({ user: user.toJSON(), token: signToken(user) });
});

// GET /api/auth/me  (requires token)
exports.me = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) throw new ApiError(404, 'Account no longer exists');
  res.status(200).json({ user: user.toJSON() });
});
