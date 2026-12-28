import { model, Schema } from 'mongoose';

import { toTitleCase } from '../../utils/format-string.js';

const driverSchema = new Schema(
  {
    driverName: { type: String, required: true, trim: true, set: toTitleCase },
    driverCellNo: { type: String, required: true, trim: true },
    driverLicenceNo: { type: String, trim: true, default: '' },
    licenseTo: { type: Date },
    aadharNo: { type: String, trim: true, default: '' },
    type: { type: String, enum: ['Own', 'Market'], default: 'Market' },
    driverPresentAddress: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true },
    tenant: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  },
  { timestamps: true }
);

driverSchema.index({ tenant: 1, driverCellNo: 1 }, { unique: true });

export default model('Driver', driverSchema);
