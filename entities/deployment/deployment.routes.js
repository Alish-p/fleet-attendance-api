import express from 'express';
import asyncHandler from 'express-async-handler';

import pagination from '../../middlewares/pagination.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';
import VehicleRequest, { REQUEST_STATUSES } from '../vehicleRequest/vehicleRequest.model.js';
import Deployment from './deployment.model.js';

const router = express.Router();

const syncRequestFulfillment = async (tenant, requestId) => {
  if (!requestId) return;
  const reqDoc = await VehicleRequest.findOne({ _id: requestId, tenant });
  if (!reqDoc || [REQUEST_STATUSES.CLOSED, REQUEST_STATUSES.CANCELLED].includes(reqDoc.status)) {
    return;
  }
  const activeCount = await Deployment.countDocuments({
    tenant,
    requestId,
    status: { $in: ['active', 'paused'] },
  });
  reqDoc.fulfilledCount = activeCount;
  if (activeCount <= 0) reqDoc.status = REQUEST_STATUSES.OPEN;
  else if (activeCount < reqDoc.quantity) reqDoc.status = REQUEST_STATUSES.PARTIALLY_FULFILLED;
  else reqDoc.status = REQUEST_STATUSES.FULFILLED;
  await reqDoc.save();
};

router.get(
  '/',
  authenticate,
  checkPermission('deployment', 'view'),
  pagination,
  asyncHandler(async (req, res) => {
    const { status, customerId, transporterId, requestId, vehicleId, city, search } = req.query;
    const filter = { tenant: req.tenant };
    if (status) filter.status = status;
    if (customerId) filter.customerId = customerId;
    if (transporterId) filter.transporterId = transporterId;
    if (requestId) filter.requestId = requestId;
    if (city) filter.city = { $regex: city, $options: 'i' };

    const andConditions = [];
    if (vehicleId) {
      andConditions.push({
        $or: [{ primaryVehicleId: vehicleId }, { 'vehicleHistory.vehicleId': vehicleId }],
      });
    }
    if (search) {
      andConditions.push({
        $or: [
          { deploymentCode: { $regex: search, $options: 'i' } },
          { billedVehicleType: { $regex: search, $options: 'i' } },
          { vendorVehicleType: { $regex: search, $options: 'i' } },
          { city: { $regex: search, $options: 'i' } },
          { hub: { $regex: search, $options: 'i' } },
        ],
      });
    }
    if (andConditions.length > 0) {
      filter.$and = andConditions;
    }

    const { limit, skip, page, rowsPerPage } = req.pagination;
    const [results, total] = await Promise.all([
      Deployment.find(filter)
        .populate({ path: 'customerId', select: 'customerName city state taxType' })
        .populate({ path: 'transporterId', select: 'transportName cellNo state taxType tdsPercentage' })
        .populate({ path: 'primaryVehicleId', select: 'vehicleNo vehicleType currentOdometer isOwn' })
        .populate({ path: 'driverId', select: 'driverName driverCellNo' })
        .populate({ path: 'customerContractId', select: 'contractNo title city billingBasis' })
        .populate({ path: 'transporterContractId', select: 'contractNo title city billingBasis' })
        .populate({ path: 'requestId', select: 'requestNo quantity fulfilledCount' })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Deployment.countDocuments(filter),
    ]);

    return res.status(200).json({ results, total, page, rowsPerPage });
  })
);

router.get(
  '/:id',
  authenticate,
  checkPermission('deployment', 'view'),
  asyncHandler(async (req, res) => {
    const doc = await Deployment.findOne({ _id: req.params.id, tenant: req.tenant })
      .populate({ path: 'customerId', select: 'customerName city state taxType' })
      .populate({ path: 'transporterId', select: 'transportName cellNo state taxType tdsPercentage' })
      .populate({ path: 'primaryVehicleId', select: 'vehicleNo vehicleType currentOdometer isOwn' })
      .populate({ path: 'driverId', select: 'driverName driverCellNo' })
      .populate({ path: 'customerContractId', select: 'contractNo title city slabs billingBasis' })
      .populate({ path: 'transporterContractId', select: 'contractNo title city slabs billingBasis' })
      .populate({ path: 'requestId', select: 'requestNo city hub vehicleType quantity' })
      .populate({ path: 'vehicleHistory.vehicleId', select: 'vehicleNo vehicleType' })
      .populate({ path: 'vehicleHistory.driverId', select: 'driverName' })
      .lean();
    if (!doc) return res.status(404).json({ message: 'Deployment not found' });
    return res.status(200).json(doc);
  })
);

router.post(
  '/',
  authenticate,
  checkPermission('deployment', 'create'),
  asyncHandler(async (req, res) => {
    const startDate = req.body.startDate ? new Date(req.body.startDate) : new Date();
    const doc = await Deployment.create({
      ...req.body,
      vendorVehicleType: req.body.vendorVehicleType || req.body.billedVehicleType,
      vehicleHistory: [
        {
          vehicleId: req.body.primaryVehicleId,
          driverId: req.body.driverId || null,
          fromDate: startDate,
          reason: 'Initial assignment',
        },
      ],
      tenant: req.tenant,
    });

    await syncRequestFulfillment(req.tenant, doc.requestId);
    return res.status(201).json(doc);
  })
);

router.put(
  '/:id',
  authenticate,
  checkPermission('deployment', 'update'),
  asyncHandler(async (req, res) => {
    const doc = await Deployment.findOneAndUpdate(
      { _id: req.params.id, tenant: req.tenant },
      { ...req.body, tenant: req.tenant },
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ message: 'Deployment not found' });
    await syncRequestFulfillment(req.tenant, doc.requestId);
    return res.status(200).json(doc);
  })
);

router.post(
  '/:id/replace-vehicle',
  authenticate,
  checkPermission('deployment', 'update'),
  asyncHandler(async (req, res) => {
    const { newVehicleId, driverId, effectiveDate, reason = 'Replacement' } = req.body;
    if (!newVehicleId) {
      return res.status(400).json({ message: 'newVehicleId is required' });
    }
    const doc = await Deployment.findOne({ _id: req.params.id, tenant: req.tenant });
    if (!doc) return res.status(404).json({ message: 'Deployment not found' });

    const swapDate = effectiveDate ? new Date(effectiveDate) : new Date();
    if (doc.vehicleHistory.length > 0) {
      const last = doc.vehicleHistory[doc.vehicleHistory.length - 1];
      if (!last.toDate) last.toDate = swapDate;
    }

    doc.vehicleHistory.push({
      vehicleId: newVehicleId,
      driverId: driverId || doc.driverId || null,
      fromDate: swapDate,
      reason,
    });
    doc.primaryVehicleId = newVehicleId;
    if (driverId !== undefined) doc.driverId = driverId || null;
    await doc.save();

    return res.status(200).json(doc);
  })
);

router.delete(
  '/:id',
  authenticate,
  checkPermission('deployment', 'delete'),
  asyncHandler(async (req, res) => {
    const deleted = await Deployment.findOneAndDelete({
      _id: req.params.id,
      tenant: req.tenant,
    });
    if (!deleted) return res.status(404).json({ message: 'Deployment not found' });
    await syncRequestFulfillment(req.tenant, deleted.requestId);
    return res.status(200).json({ message: 'Deployment deleted' });
  })
);

export default router;
