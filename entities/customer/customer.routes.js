import express from 'express';
import asyncHandler from 'express-async-handler';

import Customer from './customer.model.js';
import pagination from '../../middlewares/pagination.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';

const router = express.Router();

router.get(
  '/',
  authenticate,
  checkPermission('customer', 'view'),
  pagination,
  asyncHandler(async (req, res) => {
    const { search, isActive, taxType, city } = req.query;
    const filter = { tenant: req.tenant };
    if (isActive !== undefined && isActive !== '') filter.isActive = isActive === 'true';
    if (taxType) filter.taxType = taxType;
    if (city) filter.city = { $regex: city, $options: 'i' };
    if (search) {
      filter.$or = [
        { customerName: { $regex: search, $options: 'i' } },
        { GSTNo: { $regex: search, $options: 'i' } },
        { city: { $regex: search, $options: 'i' } },
      ];
    }

    const { limit, skip, page, rowsPerPage } = req.pagination;
    const [results, total] = await Promise.all([
      Customer.find(filter).sort({ customerName: 1 }).skip(skip).limit(limit).lean(),
      Customer.countDocuments(filter),
    ]);

    return res.status(200).json({ results, total, page, rowsPerPage });
  })
);

router.get(
  '/:id',
  authenticate,
  checkPermission('customer', 'view'),
  asyncHandler(async (req, res) => {
    const doc = await Customer.findOne({ _id: req.params.id, tenant: req.tenant }).lean();
    if (!doc) return res.status(404).json({ message: 'Customer not found' });
    return res.status(200).json(doc);
  })
);

router.post(
  '/',
  authenticate,
  checkPermission('customer', 'create'),
  asyncHandler(async (req, res) => {
    const doc = await Customer.create({ ...req.body, tenant: req.tenant });
    return res.status(201).json(doc);
  })
);

router.put(
  '/:id',
  authenticate,
  checkPermission('customer', 'update'),
  asyncHandler(async (req, res) => {
    const doc = await Customer.findOneAndUpdate(
      { _id: req.params.id, tenant: req.tenant },
      { ...req.body, tenant: req.tenant },
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ message: 'Customer not found' });
    return res.status(200).json(doc);
  })
);

router.delete(
  '/:id',
  authenticate,
  checkPermission('customer', 'delete'),
  asyncHandler(async (req, res) => {
    const deleted = await Customer.findOneAndDelete({ _id: req.params.id, tenant: req.tenant });
    if (!deleted) return res.status(404).json({ message: 'Customer not found' });
    return res.status(200).json({ message: 'Customer deleted' });
  })
);

export default router;
