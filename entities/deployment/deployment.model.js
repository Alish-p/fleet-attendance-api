import { model, Schema } from 'mongoose';

import CounterModel from '../../model/Counter.js';

export const DEPLOYMENT_STATUSES = {
  ACTIVE: 'active',
  PAUSED: 'paused',
  CLOSED: 'closed',
};

const vehicleHistorySchema = new Schema(
  {
    vehicleId: { type: Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver', default: null },
    fromDate: { type: Date, required: true },
    toDate: { type: Date, default: null },
    reason: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const deploymentSchema = new Schema(
  {
    deploymentCode: { type: String, required: true, immutable: true },
    requestId: { type: Schema.Types.ObjectId, ref: 'VehicleRequest', default: null, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    customerContractId: { type: Schema.Types.ObjectId, ref: 'Contract', default: null },
    transporterId: { type: Schema.Types.ObjectId, ref: 'Transporter', default: null, index: true },
    transporterContractId: { type: Schema.Types.ObjectId, ref: 'Contract', default: null },
    primaryVehicleId: { type: Schema.Types.ObjectId, ref: 'Vehicle', required: true, index: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver', default: null },
    billedVehicleType: { type: String, required: true, trim: true },
    vendorVehicleType: { type: String, trim: true, default: '' },
    city: { type: String, required: true, trim: true },
    hub: { type: String, trim: true, default: '' },
    shiftHours: { type: Number, enum: [12, 24], default: 12 },
    monthlyDays: { type: Number, default: 30, min: 1, max: 31 },
    startDate: { type: Date, required: true },
    endDate: { type: Date, default: null },
    status: {
      type: String,
      enum: Object.values(DEPLOYMENT_STATUSES),
      default: DEPLOYMENT_STATUSES.ACTIVE,
      index: true,
    },
    vehicleHistory: [vehicleHistorySchema],
    notes: { type: String, trim: true, default: '' },
    tenant: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  },
  { timestamps: true }
);

deploymentSchema.index({ tenant: 1, deploymentCode: 1 }, { unique: true });

deploymentSchema.pre('validate', async function (next) {
  if (!this.isNew || this.deploymentCode) return next();
  try {
    const counter = await CounterModel.findOneAndUpdate(
      { model: 'Deployment', tenant: this.tenant },
      { $inc: { seq: 1 }, $setOnInsert: { tenant: this.tenant, model: 'Deployment' } },
      { new: true, upsert: true }
    );
    this.deploymentCode = counter ? `DEP-${counter.seq}` : 'DEP-1';
    return next();
  } catch (error) {
    return next(error);
  }
});

export default model('Deployment', deploymentSchema);
