import express from 'express';
import asyncHandler from 'express-async-handler';

import Vehicle from './vehicle.model.js';
import pagination from '../../middlewares/pagination.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';

const router = express.Router();

router.get(
  '/',
  authenticate,
  checkPermission('vehicle', 'view'),
  pagination,
  asyncHandler(async (req, res) => {
    const { search, transporter, vehicleType, isOwn, isActive } = req.query;
    const filter = { tenant: req.tenant };
    if (transporter) filter.transporter = transporter;
    if (vehicleType) filter.vehicleType = vehicleType;
    if (isOwn !== undefined && isOwn !== '') filter.isOwn = isOwn === 'true';
    if (isActive !== undefined && isActive !== '') filter.isActive = isActive === 'true';
    if (search) {
      filter.$or = [
        { vehicleNo: { $regex: search, $options: 'i' } },
        { vehicleType: { $regex: search, $options: 'i' } },
      ];
    }

    const { limit, skip, page, rowsPerPage } = req.pagination;
    const [results, total] = await Promise.all([
      Vehicle.find(filter)
        .populate({ path: 'transporter', select: 'transportName ownerName cellNo' })
        .sort({ vehicleNo: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Vehicle.countDocuments(filter),
    ]);

    return res.status(200).json({ results, total, page, rowsPerPage });
  })
);

router.get(
  '/:id',
  authenticate,
  checkPermission('vehicle', 'view'),
  asyncHandler(async (req, res) => {
    const doc = await Vehicle.findOne({ _id: req.params.id, tenant: req.tenant })
      .populate({ path: 'transporter', select: 'transportName ownerName cellNo' })
      .lean();
    if (!doc) return res.status(404).json({ message: 'Vehicle not found' });
    return res.status(200).json(doc);
  })
);

router.post(
  '/',
  authenticate,
  checkPermission('vehicle', 'create'),
  asyncHandler(async (req, res) => {
    const payload = {
      ...req.body,
      transporter: req.body.isOwn ? null : req.body.transporter || null,
      tenant: req.tenant,
    };
    const doc = await Vehicle.create(payload);
    return res.status(201).json(doc);
  })
);

router.put(
  '/:id',
  authenticate,
  checkPermission('vehicle', 'update'),
  asyncHandler(async (req, res) => {
    const payload = {
      ...req.body,
      transporter: req.body.isOwn ? null : req.body.transporter || null,
      tenant: req.tenant,
    };
    const doc = await Vehicle.findOneAndUpdate(
      { _id: req.params.id, tenant: req.tenant },
      payload,
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ message: 'Vehicle not found' });
    return res.status(200).json(doc);
  })
);

router.delete(
  '/:id',
  authenticate,
  checkPermission('vehicle', 'delete'),
  asyncHandler(async (req, res) => {
    const deleted = await Vehicle.findOneAndDelete({ _id: req.params.id, tenant: req.tenant });
    if (!deleted) return res.status(404).json({ message: 'Vehicle not found' });
    return res.status(200).json({ message: 'Vehicle deleted' });
  })
);

export default router;
