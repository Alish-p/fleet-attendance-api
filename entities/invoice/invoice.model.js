import { model, Schema } from 'mongoose';

import CounterModel from '../../model/Counter.js';
import {
  TAX_TYPES,
  INVOICE_STATUS,
  DEFAULT_TAX_TYPE,
} from './invoice.constants.js';

const invoiceLineSchema = new Schema(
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

const paymentSchema = new Schema(
  {
    amount: { type: Number, required: true, min: 0 },
    date: { type: Date, default: Date.now },
    method: { type: String, default: 'BankTransfer' },
    referenceNo: { type: String, default: '' },
    remarks: { type: String, default: '' },
    paidBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

const invoiceSchema = new Schema(
  {
    invoiceNo: { type: String, required: true, immutable: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    contractId: { type: Schema.Types.ObjectId, ref: 'Contract', default: null },
    billingPeriod: {
      startDate: { type: Date, required: true },
      endDate: { type: Date, required: true },
    },
    issueDate: { type: Date, default: Date.now },
    dueDate: { type: Date, required: true },
    taxType: { type: String, enum: TAX_TYPES, default: DEFAULT_TAX_TYPE },
    lines: { type: [invoiceLineSchema], default: [] },
    invoicedAttendanceIds: [{ type: Schema.Types.ObjectId, ref: 'AttendanceLog' }],
    additionalCharges: { type: [additionalChargeSchema], default: [] },
    subtotal: { type: Number, default: 0 },
    additionalChargesTotal: { type: Number, default: 0 },
    totalAmountBeforeTax: { type: Number, default: 0 },
    taxBreakup: {
      cgst: { rate: { type: Number, default: 0 }, amount: { type: Number, default: 0 } },
      sgst: { rate: { type: Number, default: 0 }, amount: { type: Number, default: 0 } },
      igst: { rate: { type: Number, default: 0 }, amount: { type: Number, default: 0 } },
    },
    totalTax: { type: Number, default: 0 },
    netTotal: { type: Number, default: 0 },
    totalReceived: { type: Number, default: 0 },
    payments: { type: [paymentSchema], default: [] },
    invoiceStatus: {
      type: String,
      enum: Object.values(INVOICE_STATUS),
      default: INVOICE_STATUS.PENDING,
      index: true,
    },
    notes: { type: String, default: '' },
    cancellationRemarks: { type: String, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    tenant: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  },
  { timestamps: true }
);

invoiceSchema.index({ tenant: 1, invoiceNo: 1 }, { unique: true });

invoiceSchema.pre('validate', async function (next) {
  if (!this.isNew || this.invoiceNo) return next();
  try {
    const options = { new: true, upsert: true };
    const session = this.$session();
    if (session) options.session = session;
    const counter = await CounterModel.findOneAndUpdate(
      { model: 'Invoice', tenant: this.tenant },
      { $inc: { seq: 1 }, $setOnInsert: { tenant: this.tenant, model: 'Invoice' } },
      options
    );
    this.invoiceNo = counter ? `INV-${counter.seq}` : 'INV-1';
    return next();
  } catch (error) {
    return next(error);
  }
});

export default model('Invoice', invoiceSchema);
