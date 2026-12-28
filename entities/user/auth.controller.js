import mongoose from 'mongoose';
import asyncHandler from 'express-async-handler';

import UserModel from './user.model.js';
import Tenant from '../tenant/tenant.model.js';
import { sanitizeTenant } from '../../utils/tenant-utils.js';
import { generateToken } from '../../utils/generate-token.js';
import TenantMembership, { buildRolePermissions } from '../tenantMembership/tenantMembership.model.js';

async function resolveUserTenantsAndActive(user, requestedTenantId = null) {
  const memberships = await TenantMembership.find({
    user: user._id,
    status: 'active',
  }).populate({
    path: 'tenant',
    select: 'name logoUrl logoKey theme isActive config address contactDetails legalInfo bankDetails',
  });

  const accessibleTenants = memberships
    .filter((m) => m.tenant && m.tenant.isActive !== false)
    .map((m) => ({
      _id: m.tenant._id,
      name: m.tenant.name,
      logoUrl: m.tenant.logoUrl,
      theme: m.tenant.theme,
      role: m.role,
      designation: m.designation,
      isDefault: m.isDefault,
    }));

  let activeMembership = null;
  if (requestedTenantId) {
    activeMembership = memberships.find(
      (m) => m.tenant && m.tenant._id.toString() === requestedTenantId.toString()
    );
  }
  if (!activeMembership && user.lastActiveTenant) {
    activeMembership = memberships.find(
      (m) => m.tenant && m.tenant._id.toString() === user.lastActiveTenant.toString()
    );
  }
  if (!activeMembership) {
    activeMembership = memberships.find((m) => m.isDefault) || memberships[0];
  }

  return {
    accessibleTenants,
    activeMembership,
    activeTenant: activeMembership?.tenant || null,
  };
}

const formatAuthUser = (user, membership, tenantId) => ({
  _id: user._id,
  name: user.name,
  displayName: user.name,
  email: user.email,
  mobile: user.mobile,
  role: membership?.role || user.role,
  designation: membership?.designation || user.designation || '',
  permissions: membership?.permissions || {},
  tenant: tenantId,
});

export const registerBootstrap = asyncHandler(async (req, res) => {
  const {
    companyName,
    address,
    contactDetails,
    legalInfo,
    name,
    email,
    mobile,
    password,
  } = req.body;

  const existing = await UserModel.findOne({
    $or: [{ email: String(email || '').toLowerCase().trim() }, { mobile: String(mobile || '').trim() }],
  });
  if (existing) {
    return res.status(400).json({ message: 'User with this email or mobile already exists' });
  }

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const [tenant] = await Tenant.create(
      [
        {
          name: companyName,
          address,
          contactDetails: contactDetails || { email },
          legalInfo: legalInfo || {},
        },
      ],
      { session }
    );

    const [user] = await UserModel.create(
      [
        {
          name,
          email,
          mobile,
          password,
          address: address?.line1 || '',
          designation: 'Owner',
          lastActiveTenant: tenant._id,
        },
      ],
      { session }
    );

    const [membership] = await TenantMembership.create(
      [
        {
          user: user._id,
          tenant: tenant._id,
          role: 'owner',
          designation: 'Owner',
          isDefault: true,
          permissions: buildRolePermissions('owner'),
        },
      ],
      { session }
    );

    await session.commitTransaction();

    return res.status(201).json({
      accessToken: generateToken(user, tenant._id),
      user: formatAuthUser(user, membership, tenant._id),
      tenant: sanitizeTenant(tenant),
      accessibleTenants: [
        {
          _id: tenant._id,
          name: tenant.name,
          role: membership.role,
          isDefault: true,
        },
      ],
    });
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
});

export const loginUser = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const normalized = String(email || '').toLowerCase().trim();
  const user = await UserModel.findOne({ $or: [{ email: normalized }, { mobile: normalized }] });

  if (!user || !user.matchPassword(password)) {
    return res.status(400).json({ message: 'Invalid credentials' });
  }

  const { accessibleTenants, activeMembership, activeTenant } = await resolveUserTenantsAndActive(user);
  if (!activeTenant && user.role !== 'super') {
    return res.status(403).json({ message: 'User does not have an active membership in any company' });
  }

  const activeTenantId = activeTenant?._id || null;
  if (activeTenantId && String(user.lastActiveTenant) !== String(activeTenantId)) {
    user.lastActiveTenant = activeTenantId;
    await user.save();
  }

  return res.status(200).json({
    accessToken: generateToken(user, activeTenantId),
    user: formatAuthUser(user, activeMembership, activeTenantId),
    tenant: sanitizeTenant(activeTenant),
    accessibleTenants,
  });
});

export const getUser = asyncHandler(async (req, res) => {
  const { accessibleTenants } = await resolveUserTenantsAndActive(req.user, req.tenant);
  const tenant = await Tenant.findById(req.tenant);
  return res.status(200).json({
    user: req.user,
    tenant: sanitizeTenant(tenant),
    accessibleTenants,
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { oldPassword, newPassword } = req.body;
  if (!oldPassword || !newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ message: 'Valid oldPassword and newPassword (min 6 chars) are required' });
  }

  const user = await UserModel.findById(req.user._id);
  if (!user || !user.matchPassword(oldPassword)) {
    return res.status(400).json({ message: 'Incorrect old password' });
  }

  user.password = newPassword;
  await user.save();
  return res.status(200).json({ message: 'Password updated successfully' });
});

export const switchTenant = asyncHandler(async (req, res) => {
  const { tenantId } = req.body;
  if (!tenantId) {
    return res.status(400).json({ message: 'tenantId is required' });
  }

  const membership = await TenantMembership.findOne({
    user: req.user._id,
    tenant: tenantId,
    status: 'active',
  }).populate({
    path: 'tenant',
    select: 'name logoUrl logoKey theme isActive config address contactDetails legalInfo bankDetails',
  });

  if (!membership?.tenant || membership.tenant.isActive === false) {
    return res.status(403).json({ message: 'No active access to this company' });
  }

  await UserModel.updateOne({ _id: req.user._id }, { lastActiveTenant: membership.tenant._id });
  const { accessibleTenants } = await resolveUserTenantsAndActive(req.user, membership.tenant._id);

  return res.status(200).json({
    accessToken: generateToken(req.user, membership.tenant._id),
    user: formatAuthUser(req.user, membership, membership.tenant._id),
    tenant: sanitizeTenant(membership.tenant),
    accessibleTenants,
  });
});
