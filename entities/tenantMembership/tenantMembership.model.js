import mongoose from 'mongoose';

const crudSchema = {
  create: { type: Boolean, default: false },
  view: { type: Boolean, default: false },
  update: { type: Boolean, default: false },
  delete: { type: Boolean, default: false },
};

export const buildRolePermissions = (role = 'viewer') => {
  const full = { create: true, view: true, update: true, delete: true };
  const readOnly = { create: false, view: true, update: false, delete: false };
  const ops = { create: true, view: true, update: true, delete: false };

  const allResources = [
    'customer',
    'transporter',
    'vehicle',
    'driver',
    'contract',
    'vehicleRequest',
    'deployment',
    'attendance',
    'transporterAdvance',
    'invoice',
    'transporterPayment',
    'user',
  ];

  const perms = {};
  if (role === 'owner' || role === 'admin') {
    allResources.forEach((res) => {
      perms[res] = { ...full };
    });
    perms.tenant = { view: true, update: true };
    return perms;
  }

  if (role === 'manager' || role === 'dispatcher') {
    allResources.forEach((res) => {
      perms[res] = ['user', 'invoice', 'transporterPayment'].includes(res)
        ? { ...readOnly }
        : { ...ops };
    });
    perms.tenant = { view: true, update: false };
    return perms;
  }

  if (role === 'accountant') {
    allResources.forEach((res) => {
      perms[res] = ['invoice', 'transporterPayment', 'transporterAdvance', 'contract'].includes(res)
        ? { ...full }
        : { ...readOnly };
    });
    perms.tenant = { view: true, update: false };
    return perms;
  }

  allResources.forEach((res) => {
    perms[res] = { ...readOnly };
  });
  perms.tenant = { view: true, update: false };
  return perms;
};

const tenantMembershipSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tenant: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    role: {
      type: String,
      enum: ['owner', 'admin', 'manager', 'dispatcher', 'accountant', 'viewer', 'custom'],
      default: 'viewer',
    },
    designation: { type: String, trim: true, default: '' },
    status: { type: String, enum: ['active', 'suspended', 'inactive'], default: 'active', index: true },
    isDefault: { type: Boolean, default: false },
    permissions: {
      customer: crudSchema,
      transporter: crudSchema,
      vehicle: crudSchema,
      driver: crudSchema,
      contract: crudSchema,
      vehicleRequest: crudSchema,
      deployment: crudSchema,
      attendance: crudSchema,
      transporterAdvance: crudSchema,
      invoice: crudSchema,
      transporterPayment: crudSchema,
      user: crudSchema,
      tenant: {
        view: { type: Boolean, default: false },
        update: { type: Boolean, default: false },
      },
    },
  },
  { timestamps: true }
);

tenantMembershipSchema.index({ user: 1, tenant: 1 }, { unique: true });

export default mongoose.model('TenantMembership', tenantMembershipSchema);
