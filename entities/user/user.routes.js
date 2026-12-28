import express from 'express';
import asyncHandler from 'express-async-handler';

import UserModel from './user.model.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';
import TenantMembership, { buildRolePermissions } from '../tenantMembership/tenantMembership.model.js';

const router = express.Router();

router.get(
  '/',
  authenticate,
  checkPermission('user', 'view'),
  asyncHandler(async (req, res) => {
    const { search, role, status } = req.query;
    const memberships = await TenantMembership.find({ tenant: req.tenant })
      .populate({ path: 'user', select: '-password' })
      .sort({ createdAt: -1 })
      .lean();

    let results = memberships
      .filter((m) => m.user)
      .map((m) => ({
        ...m.user,
        membershipId: m._id,
        role: m.role,
        designation: m.designation,
        status: m.status,
        permissions: m.permissions,
      }));

    if (role) results = results.filter((u) => u.role === role);
    if (status) results = results.filter((u) => u.status === status);
    if (search) {
      const q = String(search).toLowerCase();
      results = results.filter((u) =>
        [u.name, u.email, u.mobile, u.designation]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(q))
      );
    }

    return res.status(200).json({ results, total: results.length });
  })
);

router.post(
  '/',
  authenticate,
  checkPermission('user', 'create'),
  asyncHandler(async (req, res) => {
    const { name, email, mobile, password, role = 'dispatcher', designation = '', permissions } = req.body;
    if (!name || !email || !mobile || !password) {
      return res.status(400).json({ message: 'name, email, mobile, and password are required' });
    }

    let user = await UserModel.findOne({ $or: [{ email: email.toLowerCase().trim() }, { mobile: mobile.trim() }] });
    if (!user) {
      user = await UserModel.create({
        name,
        email,
        mobile,
        password,
        designation,
        lastActiveTenant: req.tenant,
      });
    }

    const membership = await TenantMembership.findOneAndUpdate(
      { user: user._id, tenant: req.tenant },
      {
        $set: {
          role,
          designation,
          status: 'active',
          permissions: permissions || buildRolePermissions(role),
        },
      },
      { new: true, upsert: true }
    );

    const safeUser = user.toObject();
    delete safeUser.password;

    return res.status(201).json({
      ...safeUser,
      membershipId: membership._id,
      role: membership.role,
      designation: membership.designation,
      status: membership.status,
      permissions: membership.permissions,
    });
  })
);

router.put(
  '/:id',
  authenticate,
  checkPermission('user', 'update'),
  asyncHandler(async (req, res) => {
    const { role, designation, status, permissions, name, mobile } = req.body;
    const membership = await TenantMembership.findOne({ user: req.params.id, tenant: req.tenant });
    if (!membership) {
      return res.status(404).json({ message: 'User not found in this company' });
    }

    if (role) membership.role = role;
    if (designation !== undefined) membership.designation = designation;
    if (status) membership.status = status;
    if (permissions) membership.permissions = permissions;
    else if (role) membership.permissions = buildRolePermissions(role);
    await membership.save();

    if (name || mobile) {
      const update = {};
      if (name) update.name = name;
      if (mobile) update.mobile = mobile;
      await UserModel.updateOne({ _id: req.params.id }, { $set: update });
    }

    return res.status(200).json({ message: 'User updated', membership });
  })
);

router.delete(
  '/:id',
  authenticate,
  checkPermission('user', 'delete'),
  asyncHandler(async (req, res) => {
    const deleted = await TenantMembership.findOneAndDelete({
      user: req.params.id,
      tenant: req.tenant,
    });
    if (!deleted) {
      return res.status(404).json({ message: 'User membership not found' });
    }
    return res.status(200).json({ message: 'User removed from company' });
  })
);

export default router;
