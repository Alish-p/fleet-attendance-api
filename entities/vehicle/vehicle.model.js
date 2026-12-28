import { model, Schema } from 'mongoose';

const vehicleSchema = new Schema(
  {
    vehicleNo: { type: String, required: true, trim: true, uppercase: true },
    vehicleType: { type: String, required: true, trim: true },
    vehicleCompany: { type: String, trim: true, default: '' },
    modelType: { type: String, trim: true, default: '' },
    manufacturingYear: { type: Number },
    loadingCapacity: { type: Number },
    isOwn: { type: Boolean, default: false },
    transporter: { type: Schema.Types.ObjectId, ref: 'Transporter', default: null, index: true },
    currentOdometer: { type: Number, default: 0, min: 0 },
    currentOdometerUpdatedAt: { type: Date },
    isActive: { type: Boolean, default: true },
    notes: { type: String, default: '' },
    tenant: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  },
  { timestamps: true }
);

vehicleSchema.index({ tenant: 1, vehicleNo: 1 }, { unique: true });

export default model('Vehicle', vehicleSchema);
