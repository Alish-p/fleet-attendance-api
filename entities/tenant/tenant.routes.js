import express from 'express';
import asyncHandler from 'express-async-handler';

import Tenant from './tenant.model.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';
import { sanitizeTenant } from '../../utils/tenant-utils.js';

const router = express.Router();

router.get(
  '/current',
  authenticate,
  asyncHandler(async (req, res) => {
    const tenant = await Tenant.findById(req.tenant);
    if (!tenant) {
      return res.status(404).json({ message: 'Company not found' });
    }
    return res.status(200).json(sanitizeTenant(tenant));
  })
);

router.put(
  '/current',
  authenticate,
  checkPermission('tenant', 'update'),
  asyncHandler(async (req, res) => {
    const allowedFields = [
      'name',
      'tagline',
      'address',
      'contactDetails',
      'legalInfo',
      'bankDetails',
      'config',
      'logoUrl',
      'logoKey',
      'signatureUrl',
      'signatureKey',
    ];
    const updatePayload = {};
    allowedFields.forEach((key) => {
      if (req.body[key] !== undefined) {
        updatePayload[key] = req.body[key];
      }
    });

    const tenant = await Tenant.findByIdAndUpdate(req.tenant, updatePayload, {
      new: true,
      runValidators: true,
    });

    if (!tenant) {
      return res.status(404).json({ message: 'Company not found' });
    }
    return res.status(200).json(sanitizeTenant(tenant));
  })
);

export default router;
