import express from 'express';
import asyncHandler from 'express-async-handler';

import Contract from './contract.model.js';
import pagination from '../../middlewares/pagination.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';

const router = express.Router();

router.get(
  '/',
  authenticate,
  checkPermission('contract', 'view'),
  pagination,
  asyncHandler(async (req, res) => {
    const { partyType, status, customerId, transporterId, city, search } = req.query;
    const filter = { tenant: req.tenant };
    if (partyType) filter.partyType = partyType;
    if (status) filter.status = status;
    if (customerId) filter.customerId = customerId;
    if (transporterId) filter.transporterId = transporterId;
    if (city) filter.city = { $regex: city, $options: 'i' };
    if (search) {
      filter.$or = [
        { contractNo: { $regex: search, $options: 'i' } },
        { title: { $regex: search, $options: 'i' } },
        { city: { $regex: search, $options: 'i' } },
        { hub: { $regex: search, $options: 'i' } },
        { 'slabs.vehicleType': { $regex: search, $options: 'i' } },
      ];
    }

    const { limit, skip, page, rowsPerPage } = req.pagination;
    const [results, total] = await Promise.all([
      Contract.find(filter)
        .populate({ path: 'customerId', select: 'customerName city state taxType' })
        .populate({ path: 'transporterId', select: 'transportName state taxType tdsPercentage' })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Contract.countDocuments(filter),
    ]);

    return res.status(200).json({ results, total, page, rowsPerPage });
  })
);

router.get(
  '/:id',
  authenticate,
  checkPermission('contract', 'view'),
  asyncHandler(async (req, res) => {
    const doc = await Contract.findOne({ _id: req.params.id, tenant: req.tenant })
      .populate({ path: 'customerId', select: 'customerName city state taxType invoicePrefix invoiceDueInDays' })
      .populate({ path: 'transporterId', select: 'transportName state taxType tdsPercentage podCharges' })
      .lean();
    if (!doc) return res.status(404).json({ message: 'Contract not found' });
    return res.status(200).json(doc);
  })
);

router.post(
  '/',
  authenticate,
  checkPermission('contract', 'create'),
  asyncHandler(async (req, res) => {
    const doc = await Contract.create({
      ...req.body,
      customerId: req.body.partyType === 'customer' ? req.body.customerId : null,
      transporterId: req.body.partyType === 'transporter' ? req.body.transporterId : null,
      meta: { createdBy: { _id: req.user._id, name: req.user.name }, lastModified: new Date() },
      tenant: req.tenant,
    });
    return res.status(201).json(doc);
  })
);

router.put(
  '/:id',
  authenticate,
  checkPermission('contract', 'update'),
  asyncHandler(async (req, res) => {
    const doc = await Contract.findOneAndUpdate(
      { _id: req.params.id, tenant: req.tenant },
      {
        ...req.body,
        customerId: req.body.partyType === 'customer' ? req.body.customerId : null,
        transporterId: req.body.partyType === 'transporter' ? req.body.transporterId : null,
        'meta.lastModified': new Date(),
      },
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ message: 'Contract not found' });
    return res.status(200).json(doc);
  })
);

router.delete(
  '/:id',
  authenticate,
  checkPermission('contract', 'delete'),
  asyncHandler(async (req, res) => {
    const deleted = await Contract.findOneAndDelete({ _id: req.params.id, tenant: req.tenant });
    if (!deleted) return res.status(404).json({ message: 'Contract not found' });
    return res.status(200).json({ message: 'Contract deleted' });
  })
);

router.post(
  '/bulk-delete',
  authenticate,
  checkPermission('contract', 'delete'),
  asyncHandler(async (req, res) => {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'ids array is required' });
    }
    const result = await Contract.deleteMany({ _id: { $in: ids }, tenant: req.tenant });
    return res.status(200).json({ deletedCount: result.deletedCount });
  })
);

export default router;
