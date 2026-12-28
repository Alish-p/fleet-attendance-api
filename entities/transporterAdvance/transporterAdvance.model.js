import { model, Schema } from 'mongoose';

import { ADVANCE_STATUSES } from './transporterAdvance.constants.js';

const transporterAdvanceSchema = new Schema(
  {
    transporterId: { type: Schema.Types.ObjectId, ref: 'Transporter', required: true, index: true },
    deploymentId: { type: Schema.Types.ObjectId, ref: 'Deployment', default: null, index: true },
    vehicleId: { type: Schema.Types.ObjectId, ref: 'Vehicle', default: null },
    advanceType: { type: String, required: true, trim: true },
    amount: {
      type: Number,
      required: true,
      min: 0,
      set: (v) => Math.round(v * 100) / 100,
    },
    paidThrough: { type: String, default: 'BankTransfer' },
    date: { type: Date, default: Date.now },
    remarks: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: Object.values(ADVANCE_STATUSES),
      default: ADVANCE_STATUSES.PENDING,
      index: true,
    },
    transporterPaymentId: {
      type: Schema.Types.ObjectId,
      ref: 'TransporterPayment',
      default: null,
    },
    tenant: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  },
  { timestamps: true }
);

export default model('TransporterAdvance', transporterAdvanceSchema);
