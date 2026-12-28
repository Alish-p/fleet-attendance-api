import { model, Schema } from 'mongoose';

import CounterModel from '../../model/Counter.js';
import {
  TAX_TYPES,
  DEFAULT_TAX_TYPE,
  TRANSPORTER_PAYMENT_STATUS,
} from './transporterPayment.constants.js';

const advanceSnapshotSchema = new Schema(
  {
    advanceId: { type: Schema.Types.ObjectId, ref: 'TransporterAdvance' },
    deploymentId: { type: Schema.Types.ObjectId, ref: 'Deployment', default: null },
    vehicleNo: { type: String, default: '' },
    advanceType: { type: String, default: '' },
    amount: { type: Number, default: 0 },
    date: { type: Date },
    remarks: { type: String, default: '' },
  },
  { _id: false }
);

const paymentLineSchema = new Schema(
  {
    deploymentId: { type: Schema.Types.ObjectId, ref: 'Deployment', default: null },
    deploymentCode: { type: String, default: '' },
    vehicleId: { type: Schema.Types.ObjectId, ref: 'Vehicle', default: null },
    vehicleNo: { type: String, required: true, trim: true },
    vehicleType: { type: String, required: true, trim: true },
    billingBasis: { type: String, enum: ['full', 'prorata'], default: 'full' },
    monthlyDays: { type: Number, default: 30 },
    billableDays: { type: Number, default: 30 },
    contractHours: { type: Number, required: true },
    monthlyKm: { type: Number, required: true },
    effectiveMonthlyKm: { type: Number, default: 0 },
    baseRate: { type: Number, required: true },
    effectiveBaseRate: { type: Number, default: 0 },
    extraKmRate: { type: Number, default: 0 },
    extraHourRate: { type: Number, default: 0 },
    actualKm: { type: Number, default: 0 },
    loggedHours: { type: Number, default: 0 },
    extraKm: { type: Number, default: 0 },
    extraHours: { type: Number, default: 0 },
    extraKmAmount: { type: Number, default: 0 },
    extraHourAmount: { type: Number, default: 0 },
    penaltyAmount: { type: Number, default: 0 },
    lineTotal: { type: Number, required: true },
    attendanceLogIds: [{ type: Schema.Types.ObjectId, ref: 'AttendanceLog' }],
    remarks: { type: String, default: '' },
  },
  { _id: false }
);

const additionalChargeSchema = new Schema(
  {
    label: { type: String, required: true, trim: true },
    amount: { type: Number, required: true },
  },
  { _id: false }
);

const transporterPaymentSchema = new Schema(
  {
    paymentNo: { type: String, required: true, immutable: true },
    transporterId: { type: Schema.Types.ObjectId, ref: 'Transporter', required: true, index: true },
    contractId: { type: Schema.Types.ObjectId, ref: 'Contract', default: null },
    billingPeriod: {
      startDate: { type: Date, required: true },
      endDate: { type: Date, required: true },
    },
    issueDate: { type: Date, default: Date.now },
    paidDate: { type: Date, default: null },
    transactionId: { type: String, default: '' },
    taxType: { type: String, enum: TAX_TYPES, default: DEFAULT_TAX_TYPE },
    tdsPercentage: { type: Number, default: 0, min: 0 },
    lines: { type: [paymentLineSchema], default: [] },
    paidAttendanceIds: [{ type: Schema.Types.ObjectId, ref: 'AttendanceLog' }],
    recoveredAdvances: { type: [advanceSnapshotSchema], default: [] },
    additionalCharges: { type: [additionalChargeSchema], default: [] },
    subtotal: { type: Number, default: 0 },
    totalAdvances: { type: Number, default: 0 },
    additionalChargesTotal: { type: Number, default: 0 },
    tdsAmount: { type: Number, default: 0 },
    taxBreakup: {
      cgst: { rate: { type: Number, default: 0 }, amount: { type: Number, default: 0 } },
      sgst: { rate: { type: Number, default: 0 }, amount: { type: Number, default: 0 } },
      igst: { rate: { type: Number, default: 0 }, amount: { type: Number, default: 0 } },
    },
    totalTax: { type: Number, default: 0 },
    netPayable: { type: Number, default: 0 },
    status: {
      type: String,
      enum: Object.values(TRANSPORTER_PAYMENT_STATUS),
      default: TRANSPORTER_PAYMENT_STATUS.GENERATED,
      index: true,
    },
    notes: { type: String, default: '' },
    cancellationRemarks: { type: String, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    tenant: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  },
  { timestamps: true }
);

transporterPaymentSchema.index({ tenant: 1, paymentNo: 1 }, { unique: true });

transporterPaymentSchema.pre('validate', async function (next) {
  if (!this.isNew || this.paymentNo) return next();
  try {
    const counter = await CounterModel.findOneAndUpdate(
      { model: 'TransporterPayment', tenant: this.tenant },
      { $inc: { seq: 1 }, $setOnInsert: { tenant: this.tenant, model: 'TransporterPayment' } },
      { new: true, upsert: true }
    );
    this.paymentNo = counter ? `TPR-${counter.seq}` : 'TPR-1';
    return next();
  } catch (error) {
    return next(error);
  }
});

export default model('TransporterPayment', transporterPaymentSchema);
