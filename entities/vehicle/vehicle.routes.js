import express from 'express';
import mongoose from 'mongoose';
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
    const baseFilter = { tenant: new mongoose.Types.ObjectId(req.tenant) };
    if (transporter && mongoose.Types.ObjectId.isValid(transporter)) {
      baseFilter.transporter = new mongoose.Types.ObjectId(transporter);
    }
    if (isOwn !== undefined && isOwn !== '') baseFilter.isOwn = isOwn === 'true';
    if (isActive !== undefined && isActive !== '') baseFilter.isActive = isActive === 'true';
    if (search) {
      baseFilter.$or = [
        { vehicleNo: { $regex: search, $options: 'i' } },
        { vehicleType: { $regex: search, $options: 'i' } },
      ];
    }

    const filter = { ...baseFilter };
    if (vehicleType) filter.vehicleType = vehicleType;

    const { limit, skip, page, rowsPerPage } = req.pagination;
    const [results, total, typeCountsAgg] = await Promise.all([
      Vehicle.find(filter)
        .populate({ path: 'transporter', select: 'transportName ownerName cellNo' })
        .sort({ vehicleNo: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Vehicle.countDocuments(filter),
      Vehicle.aggregate([
        { $match: baseFilter },
        { $group: { _id: '$vehicleType', count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
    ]);

    const vehicleTypeCounts = typeCountsAgg
      .filter((entry) => entry._id)
      .map((entry) => ({ value: entry._id, count: entry.count }));
    const allCount = vehicleTypeCounts.reduce((sum, entry) => sum + entry.count, 0);

    return res
      .status(200)
      .json({ results, total, page, rowsPerPage, allCount, vehicleTypeCounts });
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
