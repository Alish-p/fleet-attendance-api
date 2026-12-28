import express from 'express';
import asyncHandler from 'express-async-handler';

import pagination from '../../middlewares/pagination.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';
import VehicleRequest from './vehicleRequest.model.js';

const router = express.Router();

router.get(
  '/',
  authenticate,
  checkPermission('vehicleRequest', 'view'),
  pagination,
  asyncHandler(async (req, res) => {
    const { status, customerId, city, search } = req.query;
    const filter = { tenant: req.tenant };
    if (status) filter.status = status;
    if (customerId) filter.customerId = customerId;
    if (city) filter.city = { $regex: city, $options: 'i' };
    if (search) {
      filter.$or = [
        { requestNo: { $regex: search, $options: 'i' } },
        { city: { $regex: search, $options: 'i' } },
        { hub: { $regex: search, $options: 'i' } },
        { vehicleType: { $regex: search, $options: 'i' } },
      ];
    }

    const { limit, skip, page, rowsPerPage } = req.pagination;
    const [results, total] = await Promise.all([
      VehicleRequest.find(filter)
        .populate({ path: 'customerId', select: 'customerName city state' })
        .populate({ path: 'customerContractId', select: 'contractNo title city' })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      VehicleRequest.countDocuments(filter),
    ]);

    return res.status(200).json({ results, total, page, rowsPerPage });
  })
);

router.get(
  '/:id',
  authenticate,
  checkPermission('vehicleRequest', 'view'),
  asyncHandler(async (req, res) => {
    const doc = await VehicleRequest.findOne({ _id: req.params.id, tenant: req.tenant })
      .populate({ path: 'customerId', select: 'customerName city state' })
      .populate({ path: 'customerContractId', select: 'contractNo title slabs' })
      .lean();
    if (!doc) return res.status(404).json({ message: 'Vehicle request not found' });
    return res.status(200).json(doc);
  })
);

router.post(
  '/',
  authenticate,
  checkPermission('vehicleRequest', 'create'),
  asyncHandler(async (req, res) => {
    const doc = await VehicleRequest.create({
      ...req.body,
      createdBy: req.user._id,
      tenant: req.tenant,
    });
    return res.status(201).json(doc);
  })
);

router.put(
  '/:id',
  authenticate,
  checkPermission('vehicleRequest', 'update'),
  asyncHandler(async (req, res) => {
    const doc = await VehicleRequest.findOneAndUpdate(
      { _id: req.params.id, tenant: req.tenant },
      { ...req.body, tenant: req.tenant },
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ message: 'Vehicle request not found' });
    return res.status(200).json(doc);
  })
);

router.delete(
  '/:id',
  authenticate,
  checkPermission('vehicleRequest', 'delete'),
  asyncHandler(async (req, res) => {
    const deleted = await VehicleRequest.findOneAndDelete({
      _id: req.params.id,
      tenant: req.tenant,
    });
    if (!deleted) return res.status(404).json({ message: 'Vehicle request not found' });
    return res.status(200).json({ message: 'Vehicle request deleted' });
  })
);

export default router;
