import { model, Schema } from 'mongoose';

import CounterModel from '../../model/Counter.js';

export const REQUEST_STATUSES = {
  OPEN: 'open',
  PARTIALLY_FULFILLED: 'partially_fulfilled',
  FULFILLED: 'fulfilled',
  CLOSED: 'closed',
  CANCELLED: 'cancelled',
};

const vehicleRequestSchema = new Schema(
  {
    requestNo: { type: String, required: true, immutable: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    customerContractId: { type: Schema.Types.ObjectId, ref: 'Contract', default: null },
    city: { type: String, required: true, trim: true },
    hub: { type: String, trim: true, default: '' },
    vehicleType: { type: String, required: true, trim: true },
    shiftHours: { type: Number, enum: [12, 24], default: 12 },
    monthlyDays: { type: Number, default: 30, min: 1, max: 31 },
    quantity: { type: Number, required: true, min: 1, default: 1 },
    fulfilledCount: { type: Number, default: 0, min: 0 },
    startDate: { type: Date, required: true },
    endDate: { type: Date, default: null },
    status: {
      type: String,
      enum: Object.values(REQUEST_STATUSES),
      default: REQUEST_STATUSES.OPEN,
      index: true,
    },
    notes: { type: String, trim: true, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    tenant: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  },
  { timestamps: true }
);

vehicleRequestSchema.index({ tenant: 1, requestNo: 1 }, { unique: true });

vehicleRequestSchema.pre('validate', async function (next) {
  if (!this.isNew || this.requestNo) return next();
  try {
    const counter = await CounterModel.findOneAndUpdate(
      { model: 'VehicleRequest', tenant: this.tenant },
      { $inc: { seq: 1 }, $setOnInsert: { tenant: this.tenant, model: 'VehicleRequest' } },
      { new: true, upsert: true }
    );
    this.requestNo = counter ? `REQ-${counter.seq}` : 'REQ-1';
    return next();
  } catch (error) {
    return next(error);
  }
});

export default model('VehicleRequest', vehicleRequestSchema);
