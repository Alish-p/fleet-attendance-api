import { model, Schema } from 'mongoose';

import {
  TAX_TYPES,
  DEFAULT_TAX_TYPE,
} from '../transporterPayment/transporterPayment.constants.js';

const transporterSchema = new Schema(
  {
    transportName: { type: String, required: true, trim: true },
    ownerName: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    city: { type: String, trim: true, default: '' },
    state: { type: String, required: true, trim: true },
    pinNo: { type: String, trim: true, default: '' },
    cellNo: { type: String, required: true, trim: true },
    emailId: { type: String, trim: true, default: '' },
    paymentMode: { type: String, default: 'BankTransfer' },
    panNo: { type: String, trim: true, default: '' },
    gstNo: { type: String, trim: true, default: '' },
    taxType: { type: String, enum: TAX_TYPES, default: DEFAULT_TAX_TYPE, required: true },
    tdsPercentage: { type: Number, default: 1, min: 0 },
    podCharges: { type: Number, default: 0, min: 0 },
    bankDetails: {
      name: { type: String, default: '' },
      branch: { type: String, default: '' },
      ifsc: { type: String, default: '' },
      place: { type: String, default: '' },
      accNo: { type: String, default: '' },
    },
    isActive: { type: Boolean, default: true },
    tenant: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  },
  { timestamps: true }
);

transporterSchema.index({ tenant: 1, transportName: 1 });

export default model('Transporter', transporterSchema);
