import express from 'express';
import asyncHandler from 'express-async-handler';

import pagination from '../../middlewares/pagination.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';
import TransporterAdvance from './transporterAdvance.model.js';
import { ADVANCE_STATUSES } from './transporterAdvance.constants.js';

const router = express.Router();

router.get(
  '/',
  authenticate,
  checkPermission('transporterAdvance', 'view'),
  pagination,
  asyncHandler(async (req, res) => {
    const { transporterId, deploymentId, vehicleId, status, advanceType } = req.query;
    const filter = { tenant: req.tenant };
    if (transporterId) filter.transporterId = transporterId;
    if (deploymentId) filter.deploymentId = deploymentId;
    if (vehicleId) filter.vehicleId = vehicleId;
    if (status) filter.status = status;
    if (advanceType) filter.advanceType = advanceType;

    const { limit, skip, page, rowsPerPage } = req.pagination;
    const [results, total] = await Promise.all([
      TransporterAdvance.find(filter)
        .populate({ path: 'transporterId', select: 'transportName' })
        .populate({ path: 'deploymentId', select: 'deploymentCode city hub' })
        .populate({ path: 'vehicleId', select: 'vehicleNo vehicleType' })
        .populate({ path: 'transporterPaymentId', select: 'paymentNo' })
        .sort({ date: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      TransporterAdvance.countDocuments(filter),
    ]);

    return res.status(200).json({ results, total, page, rowsPerPage });
  })
);

router.post(
  '/',
  authenticate,
  checkPermission('transporterAdvance', 'create'),
  asyncHandler(async (req, res) => {
    const doc = await TransporterAdvance.create({
      ...req.body,
      status: ADVANCE_STATUSES.PENDING,
      tenant: req.tenant,
    });
    return res.status(201).json(doc);
  })
);

router.put(
  '/:id',
  authenticate,
  checkPermission('transporterAdvance', 'update'),
  asyncHandler(async (req, res) => {
    const existing = await TransporterAdvance.findOne({ _id: req.params.id, tenant: req.tenant });
    if (!existing) return res.status(404).json({ message: 'Advance not found' });
    if (existing.status === ADVANCE_STATUSES.RECOVERED) {
      return res.status(400).json({ message: 'Recovered advance cannot be modified' });
    }
    Object.assign(existing, req.body, { tenant: req.tenant });
    await existing.save();
    return res.status(200).json(existing);
  })
);

router.delete(
  '/:id',
  authenticate,
  checkPermission('transporterAdvance', 'delete'),
  asyncHandler(async (req, res) => {
    const existing = await TransporterAdvance.findOne({ _id: req.params.id, tenant: req.tenant });
    if (!existing) return res.status(404).json({ message: 'Advance not found' });
    if (existing.status === ADVANCE_STATUSES.RECOVERED) {
      return res.status(400).json({ message: 'Recovered advance cannot be deleted' });
    }
    await existing.deleteOne();
    return res.status(200).json({ message: 'Advance deleted' });
  })
);

export default router;
