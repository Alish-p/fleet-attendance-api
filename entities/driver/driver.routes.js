import express from 'express';
import asyncHandler from 'express-async-handler';

import Driver from './driver.model.js';
import pagination from '../../middlewares/pagination.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';

const router = express.Router();

router.get(
  '/',
  authenticate,
  checkPermission('driver', 'view'),
  pagination,
  asyncHandler(async (req, res) => {
    const { search, isActive, type } = req.query;
    const filter = { tenant: req.tenant };
    if (isActive !== undefined && isActive !== '') filter.isActive = isActive === 'true';
    if (type) filter.type = type;
    if (search) {
      filter.$or = [
        { driverName: { $regex: search, $options: 'i' } },
        { driverCellNo: { $regex: search, $options: 'i' } },
        { driverLicenceNo: { $regex: search, $options: 'i' } },
      ];
    }

    const { limit, skip, page, rowsPerPage } = req.pagination;
    const [results, total] = await Promise.all([
      Driver.find(filter).sort({ driverName: 1 }).skip(skip).limit(limit).lean(),
      Driver.countDocuments(filter),
    ]);

    return res.status(200).json({ results, total, page, rowsPerPage });
  })
);

router.get(
  '/:id',
  authenticate,
  checkPermission('driver', 'view'),
  asyncHandler(async (req, res) => {
    const doc = await Driver.findOne({ _id: req.params.id, tenant: req.tenant }).lean();
    if (!doc) return res.status(404).json({ message: 'Driver not found' });
    return res.status(200).json(doc);
  })
);

router.post(
  '/',
  authenticate,
  checkPermission('driver', 'create'),
  asyncHandler(async (req, res) => {
    const doc = await Driver.create({ ...req.body, tenant: req.tenant });
    return res.status(201).json(doc);
  })
);

router.put(
  '/:id',
  authenticate,
  checkPermission('driver', 'update'),
  asyncHandler(async (req, res) => {
    const doc = await Driver.findOneAndUpdate(
      { _id: req.params.id, tenant: req.tenant },
      { ...req.body, tenant: req.tenant },
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ message: 'Driver not found' });
    return res.status(200).json(doc);
  })
);

router.delete(
  '/:id',
  authenticate,
  checkPermission('driver', 'delete'),
  asyncHandler(async (req, res) => {
    const deleted = await Driver.findOneAndDelete({ _id: req.params.id, tenant: req.tenant });
    if (!deleted) return res.status(404).json({ message: 'Driver not found' });
    return res.status(200).json({ message: 'Driver deleted' });
  })
);

export default router;
