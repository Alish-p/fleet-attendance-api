import express from 'express';
import asyncHandler from 'express-async-handler';

import Tenant from './tenant.model.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';
import { toDotNotation, sanitizeTenant } from '../../utils/tenant-utils.js';

const router = express.Router();

function normalizeVehicleTypesConfig(rawTypes) {
  if (!Array.isArray(rawTypes)) {
    return { error: 'config.vehicle.types must be an array' };
  }

  const seen = new Set();
  const normalized = [];

  rawTypes.forEach((item) => {
    const value =
      typeof item === 'string'
        ? item.trim()
        : String(item?.value ?? item?.label ?? '').trim();
    const label = typeof item === 'string' ? value : String(item?.label ?? value).trim();

    if (!value) return;

    const dedupeKey = value.toLowerCase();
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);

    normalized.push({ label, value });
  });

  if (normalized.length === 0) {
    return { error: 'At least one vehicle type is required' };
  }

  return { types: normalized };
}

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

    if (req.body.config?.vehicle?.types !== undefined) {
      const { types, error } = normalizeVehicleTypesConfig(req.body.config.vehicle.types);
      if (error) {
        return res.status(400).json({ message: error });
      }
      updatePayload.config = {
        ...updatePayload.config,
        vehicle: {
          ...updatePayload.config?.vehicle,
          types,
        },
      };
    }

    const dotUpdates = toDotNotation(updatePayload);

    const tenant = await Tenant.findByIdAndUpdate(
      req.tenant,
      { $set: dotUpdates },
      { new: true, runValidators: true }
    );

    if (!tenant) {
      return res.status(404).json({ message: 'Company not found' });
    }
    return res.status(200).json(sanitizeTenant(tenant));
  })
);

export default router;
