/**
 * middleware/validate.js — runs express-validator chains and turns any
 * failures into one 400 response: { message:'Validation failed',
 * errors:[{field,message}] }.
 * Usage: router.post('/', validate(createServiceRules), controller)
 */
const { validationResult } = require('express-validator');
const ApiError = require('../utils/ApiError');

/**
 * @param {import('express-validator').ValidationChain[]} rules
 */
function validate(rules) {
  return [
    ...rules,
    (req, res, next) => {
      const result = validationResult(req);
      if (result.isEmpty()) return next();

      const errors = result.array().map((e) => ({
        field: e.path || e.param || 'body',
        message: e.msg,
      }));
      return next(new ApiError(400, 'Validation failed', { errors }));
    },
  ];
}

module.exports = validate;
