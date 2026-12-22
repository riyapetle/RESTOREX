/**
 * middleware/auth.js — JWT authentication + role authorisation.
 *
 *   router.post('/', authenticate, authorize('admin','engineer'), handler)
 *
 * authenticate: requires "Authorization: Bearer <token>", attaches
 * { id, role, email } to req.user. authorize: checks the role allowlist.
 */
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyToken } = require('../utils/tokens');

const authenticate = asyncHandler((req, res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    throw new ApiError(401, 'Authentication required — send "Authorization: Bearer <token>"');
  }

  const payload = verifyToken(token);
  req.user = { id: payload.sub, role: payload.role, email: payload.email };
  next();
});

/** Allow only the given roles (use after authenticate). */
function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Authentication required'));
    if (!roles.includes(req.user.role)) {
      return next(new ApiError(403, `Role "${req.user.role}" is not allowed to do this`));
    }
    return next();
  };
}

module.exports = { authenticate, authorize };
