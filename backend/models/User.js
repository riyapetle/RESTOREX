/**
 * models/User.js — platform account.
 * Passwords are stored only as bcrypt hashes (passwordHash, select:false
 * so it never appears in query results); never in plain text.
 */
const mongoose = require('mongoose');

const USER_ROLES = ['admin', 'engineer', 'viewer'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Email is not valid'],
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: USER_ROLES, default: 'engineer' },
  },
  {
    timestamps: true,
    toJSON: {
      // belt-and-braces: never serialise the hash, even if selected
      transform: (doc, ret) => {
        delete ret.passwordHash;
        delete ret.__v;
        return ret;
      },
    },
  }
);

module.exports = mongoose.model('User', userSchema);
module.exports.USER_ROLES = USER_ROLES;
