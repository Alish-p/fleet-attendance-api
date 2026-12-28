import { model, Schema } from 'mongoose';

import { toTitleCase } from '../../utils/format-string.js';
import { TAX_TYPES, DEFAULT_TAX_TYPE } from '../invoice/invoice.constants.js';

const customerSchema = new Schema(
  {
    customerName: { type: String, required: true, trim: true, set: toTitleCase },
    GSTNo: { type: String, trim: true, default: '' },
    PANNo: { type: String, trim: true, default: '' },
    taxType: { type: String, enum: TAX_TYPES, default: DEFAULT_TAX_TYPE, required: true },
    address: { type: String, required: true, trim: true },
    city: { type: String, trim: true, default: '' },
    state: { type: String, required: true, trim: true },
    pinCode: { type: String, trim: true, default: '' },
    cellNo: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, default: '' },
    bankDetails: {
      name: { type: String, default: '' },
      branch: { type: String, default: '' },
      ifsc: { type: String, default: '' },
      place: { type: String, default: '' },
      accNo: { type: String, default: '' },
    },
    invoicePrefix: { type: String, required: true, trim: true, uppercase: true },
    invoiceSuffix: { type: String, default: '', trim: true },
    currentInvoiceSerialNumber: { type: Number, default: 1, min: 1 },
    invoiceDueInDays: { type: Number, default: 10, min: 0 },
    isActive: { type: Boolean, default: true },
    tenant: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  },
  { timestamps: true }
);

customerSchema.index({ tenant: 1, customerName: 1 });

export default model('Customer', customerSchema);
