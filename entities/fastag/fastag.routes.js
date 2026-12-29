import { Router } from 'express';
import asyncHandler from 'express-async-handler';

import Vehicle from '../vehicle/vehicle.model.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';
import { fetchFastagCrossings, normalizeFastagResponse } from '../../helpers/fastag.js';

const router = Router();

// GET /api/fastag/:vehicleNo — Fetch recent FASTag toll crossings for a tenant vehicle
router.get(
  '/:vehicleNo',
  authenticate,
  checkPermission('vehicle', 'view'),
  asyncHandler(async (req, res) => {
    const trimmed = String(req.params?.vehicleNo || '').trim();
    if (!trimmed) {
      return res.status(400).json({ message: 'vehicleNo is required' });
    }

    let vehicle = await Vehicle.findOne({ tenant: req.tenant, vehicleNo: trimmed })
      .select('_id vehicleNo isOwn')
      .lean();

    if (!vehicle && trimmed.toUpperCase() !== trimmed) {
      vehicle = await Vehicle.findOne({ tenant: req.tenant, vehicleNo: trimmed.toUpperCase() })
        .select('_id vehicleNo isOwn')
        .lean();
    }

    if (!vehicle) {
      return res.status(404).json({ message: 'Vehicle not found for this tenant' });
    }

    try {
      const raw = await fetchFastagCrossings(vehicle.vehicleNo);
      const normalized = normalizeFastagResponse(raw, vehicle.vehicleNo);
      return res.status(200).json({
        ...normalized,
        vehicleNo: vehicle.vehicleNo,
      });
    } catch (err) {
      console.error(
        { error: err.message, tenantId: String(req.tenant), vehicleNo: vehicle.vehicleNo },
        'Failed to fetch FASTag location from provider'
      );
      return res.status(502).json({
        message: 'Failed to fetch FASTag location from provider',
        error: err.message,
      });
    }
  })
);

export default router;
