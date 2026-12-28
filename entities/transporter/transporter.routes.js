import express from 'express';
import asyncHandler from 'express-async-handler';

import Transporter from './transporter.model.js';
import pagination from '../../middlewares/pagination.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';

const router = express.Router();

router.get(
  '/',
  authenticate,
  checkPermission('transporter', 'view'),
  pagination,
  asyncHandler(async (req, res) => {
    const { search, isActive, taxType, state } = req.query;
    const filter = { tenant: req.tenant };
    if (isActive !== undefined && isActive !== '') filter.isActive = isActive === 'true';
    if (taxType) filter.taxType = taxType;
    if (state) filter.state = { $regex: state, $options: 'i' };
    if (search) {
      filter.$or = [
        { transportName: { $regex: search, $options: 'i' } },
        { ownerName: { $regex: search, $options: 'i' } },
        { cellNo: { $regex: search, $options: 'i' } },
      ];
    }

    const { limit, skip, page, rowsPerPage } = req.pagination;
    const [results, total] = await Promise.all([
      Transporter.find(filter).sort({ transportName: 1 }).skip(skip).limit(limit).lean(),
      Transporter.countDocuments(filter),
    ]);

    return res.status(200).json({ results, total, page, rowsPerPage });
  })
);

router.get(
  '/:id',
  authenticate,
  checkPermission('transporter', 'view'),
  asyncHandler(async (req, res) => {
    const doc = await Transporter.findOne({ _id: req.params.id, tenant: req.tenant }).lean();
    if (!doc) return res.status(404).json({ message: 'Transporter not found' });
    return res.status(200).json(doc);
  })
);

router.post(
  '/',
  authenticate,
  checkPermission('transporter', 'create'),
  asyncHandler(async (req, res) => {
    const doc = await Transporter.create({ ...req.body, tenant: req.tenant });
    return res.status(201).json(doc);
  })
);

router.put(
  '/:id',
  authenticate,
  checkPermission('transporter', 'update'),
  asyncHandler(async (req, res) => {
    const doc = await Transporter.findOneAndUpdate(
      { _id: req.params.id, tenant: req.tenant },
      { ...req.body, tenant: req.tenant },
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ message: 'Transporter not found' });
    return res.status(200).json(doc);
  })
);

router.delete(
  '/:id',
  authenticate,
  checkPermission('transporter', 'delete'),
  asyncHandler(async (req, res) => {
    const deleted = await Transporter.findOneAndDelete({ _id: req.params.id, tenant: req.tenant });
    if (!deleted) return res.status(404).json({ message: 'Transporter not found' });
    return res.status(200).json({ message: 'Transporter deleted' });
  })
);

export default router;
