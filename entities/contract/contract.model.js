import { model, Schema } from 'mongoose';

import CounterModel from '../../model/Counter.js';
import {
  CONTRACT_STATUSES,
  BILLING_BASIS_VALUES,
  CONTRACT_STATUS_VALUES,
  EXTRA_HOUR_BASIS_VALUES,
  CONTRACT_PARTY_TYPE_VALUES,
} from './contract.constants.js';

const contractSlabSchema = new Schema(
  {
    vehicleType: { type: String, required: true, trim: true },
    monthlyDays: { type: Number, default: 30, min: 1, max: 31 },
    contractHours: { type: Number, required: true, min: 1, max: 24 },
    monthlyKm: { type: Number, required: true, min: 0 },
    baseRate: { type: Number, required: true, min: 0 },
    extraKmRate: { type: Number, default: 0, min: 0 },
    extraHourRate: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const contractSchema = new Schema(
  {
    contractNo: { type: String, required: true, immutable: true },
    title: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: '' },
    hub: { type: String, trim: true, default: '' },
    partyType: { type: String, enum: CONTRACT_PARTY_TYPE_VALUES, required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', default: null },
    transporterId: { type: Schema.Types.ObjectId, ref: 'Transporter', default: null },
    billingBasis: { type: String, enum: BILLING_BASIS_VALUES, default: 'full' },
    extraHourBasis: { type: String, enum: EXTRA_HOUR_BASIS_VALUES, default: 'daily' },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date, required: true },
    status: { type: String, enum: CONTRACT_STATUS_VALUES, default: CONTRACT_STATUSES.ACTIVE },
    notes: { type: String, trim: true, default: '' },
    slabs: {
      type: [contractSlabSchema],
      validate: {
        validator: (val) => Array.isArray(val) && val.length > 0,
        message: 'At least one rate slab is required',
      },
    },
    meta: {
      createdBy: {
        _id: { type: Schema.Types.ObjectId, ref: 'User' },
        name: String,
      },
      lastModified: { type: Date },
    },
    tenant: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  },
  { timestamps: true }
);

contractSchema.index({ tenant: 1, contractNo: 1 }, { unique: true });
contractSchema.index({ tenant: 1, partyType: 1, status: 1 });
contractSchema.index({ tenant: 1, customerId: 1 });
contractSchema.index({ tenant: 1, transporterId: 1 });

contractSchema.pre('validate', async function (next) {
  if (!this.isNew || this.contractNo) return next();
  try {
    const counter = await CounterModel.findOneAndUpdate(
      { model: 'Contract', tenant: this.tenant },
      { $inc: { seq: 1 }, $setOnInsert: { tenant: this.tenant, model: 'Contract' } },
      { new: true, upsert: true }
    );
    this.contractNo = counter ? `CNT-${counter.seq}` : 'CNT-1';
    return next();
  } catch (error) {
    return next(error);
  }
});

export default model('Contract', contractSchema);
