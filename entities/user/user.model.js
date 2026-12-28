import crypto from 'crypto';
import mongoose from 'mongoose';

import { toTitleCase } from '../../utils/format-string.js';

const hashPassword = (plain) => {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
};

const verifyPassword = (plain, stored) => {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const derived = crypto.scryptSync(plain, salt, 64);
  const storedBuf = Buffer.from(key, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
};

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, set: toTitleCase },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    mobile: { type: String, required: true, unique: true, trim: true },
    address: { type: String, default: '' },
    password: { type: String, required: true },
    designation: { type: String, default: '' },
    role: { type: String, enum: ['user', 'super'], default: 'user', index: true },
    lastActiveTenant: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', index: true },
    lastSeen: { type: Date },
  },
  { timestamps: true }
);

userSchema.pre('save', function (next) {
  if (!this.isModified('password')) return next();
  this.password = hashPassword(this.password);
  return next();
});

userSchema.methods.matchPassword = function (enteredPassword) {
  return verifyPassword(enteredPassword, this.password);
};

export default mongoose.model('User', userSchema);
