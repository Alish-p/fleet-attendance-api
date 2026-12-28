import { model, Schema } from 'mongoose';

export const ATTENDANCE_STATUSES = {
  PRESENT: 'present',
  ABSENT: 'absent',
  HALF_DAY: 'half_day',
  REPLACEMENT: 'replacement',
  BREAKDOWN: 'breakdown',
  WEEK_OFF: 'week_off',
};

export const ATTENDANCE_STATUS_VALUES = Object.values(ATTENDANCE_STATUSES);

const attendanceLogSchema = new Schema(
  {
    deploymentId: { type: Schema.Types.ObjectId, ref: 'Deployment', required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    transporterId: { type: Schema.Types.ObjectId, ref: 'Transporter', default: null, index: true },
    attendanceDate: { type: Date, required: true, index: true },
    dateKey: { type: String, required: true }, // YYYY-MM-DD in IST/local calendar for unique slot-day index
    status: {
      type: String,
      enum: ATTENDANCE_STATUS_VALUES,
      default: ATTENDANCE_STATUSES.PRESENT,
      required: true,
    },
    actualVehicleId: { type: Schema.Types.ObjectId, ref: 'Vehicle', default: null },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver', default: null },
    startTime: { type: String, trim: true, default: '' }, // HH:mm
    endTime: { type: String, trim: true, default: '' }, // HH:mm
    dutyHours: { type: Number, default: 0, min: 0 },
    extraHours: { type: Number, default: 0, min: 0 },
    startKm: { type: Number, default: null, min: 0 },
    endKm: { type: Number, default: null, min: 0 },
    totalKm: { type: Number, default: 0, min: 0 },
    penaltyAmount: { type: Number, default: 0, min: 0 },
    remarks: { type: String, trim: true, default: '' },
    proofUrls: [{ type: String }],
    customerInvoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', default: null, index: true },
    transporterPaymentId: {
      type: Schema.Types.ObjectId,
      ref: 'TransporterPayment',
      default: null,
      index: true,
    },
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    tenant: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  },
  { timestamps: true }
);

attendanceLogSchema.index({ tenant: 1, deploymentId: 1, dateKey: 1 }, { unique: true });

export default model('AttendanceLog', attendanceLogSchema);
