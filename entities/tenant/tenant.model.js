import { model, Schema } from 'mongoose';

import { DEFAULT_VEHICLE_TYPES } from './tenant.constants.js';
import { TAX_TYPES, DEFAULT_TAX_TYPE } from '../invoice/invoice.constants.js';
import {
  TAX_TYPES as TRANSPORTER_TAX_TYPES,
  DEFAULT_TAX_TYPE as DEFAULT_TRANSPORTER_TAX_TYPE,
} from '../transporterPayment/transporterPayment.constants.js';

const optionSchema = new Schema(
  {
    label: { type: String, required: true },
    value: { type: String, required: true },
  },
  { _id: false }
);

const tenantSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    tagline: { type: String, default: '' },
    theme: { type: String, default: 'default' },
    logoKey: { type: String, default: null },
    logoUrl: { type: String, default: null },
    signatureKey: { type: String, default: null },
    signatureUrl: { type: String, default: null },
    address: {
      line1: { type: String, required: true },
      line2: { type: String, default: '' },
      city: { type: String, required: true },
      state: { type: String, required: true },
      pincode: { type: String, required: true },
    },
    contactDetails: {
      email: { type: String, required: true },
      phone: { type: String, default: '' },
      website: { type: String, default: '' },
    },
    legalInfo: {
      panNumber: { type: String, default: '' },
      gstNumber: { type: String, default: '' },
      registeredState: { type: String, default: '' },
    },
    bankDetails: {
      name: { type: String, default: '' },
      branch: { type: String, default: '' },
      ifsc: { type: String, default: '' },
      place: { type: String, default: '' },
      accNo: { type: String, default: '' },
    },
    config: {
      vehicle: {
        types: { type: [optionSchema], default: DEFAULT_VEHICLE_TYPES },
      },
      attendance: {
        defaultShiftHours: { type: Number, enum: [12, 24], default: 12 },
        defaultMonthlyDays: { type: Number, default: 30, min: 1, max: 31 },
        defaultBillingBasis: { type: String, enum: ['full', 'prorata'], default: 'full' },
        defaultExtraHourBasis: { type: String, enum: ['daily', 'monthly'], default: 'daily' },
      },
      invoice: {
        defaultDueInDays: { type: Number, default: 10 },
        defaultTaxType: { type: String, enum: TAX_TYPES, default: DEFAULT_TAX_TYPE },
        sacCode: { type: String, trim: true, default: '996511' },
        termsAndConditions: { type: String, default: '' },
      },
      transporterPayment: {
        defaultTaxType: {
          type: String,
          enum: TRANSPORTER_TAX_TYPES,
          default: DEFAULT_TRANSPORTER_TAX_TYPE,
        },
        defaultTdsPercentage: { type: Number, default: 1 },
        defaultPodCharges: { type: Number, default: 0 },
      },
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default model('Tenant', tenantSchema);
