import express from 'express';
import asyncHandler from 'express-async-handler';

import { roundCurrency } from '../../utils/format-utils.js';
import { computeDutyAndExtraHours } from '../../utils/slab-utils.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';
import Deployment from '../deployment/deployment.model.js';
import Vehicle from '../vehicle/vehicle.model.js';
import AttendanceLog, { ATTENDANCE_STATUSES } from './attendance.model.js';
import { toDateKey } from './attendance.utils.js';

const router = express.Router();

const buildNormalizedEntry = (entry, deployment, tenant, userId) => {
  const dateKey = toDateKey(entry.attendanceDate || entry.dateKey);
  const attendanceDate = new Date(`${dateKey}T00:00:00.000Z`);
  const status = entry.status || ATTENDANCE_STATUSES.PRESENT;

  const isNonWorking = [ATTENDANCE_STATUSES.ABSENT, ATTENDANCE_STATUSES.WEEK_OFF].includes(status);

  const startKm =
    entry.startKm !== '' && entry.startKm !== null && entry.startKm !== undefined
      ? Number(entry.startKm)
      : null;
  const endKm =
    entry.endKm !== '' && entry.endKm !== null && entry.endKm !== undefined
      ? Number(entry.endKm)
      : null;

  const totalKm =
    !isNonWorking && startKm !== null && endKm !== null && endKm >= startKm
      ? roundCurrency(endKm - startKm)
      : 0;

  const { dutyHours, extraHours } = isNonWorking
    ? { dutyHours: 0, extraHours: 0 }
    : computeDutyAndExtraHours({
        startTime: entry.startTime,
        endTime: entry.endTime,
        shiftHours: deployment.shiftHours || 12,
      });

  return {
    tenant,
    deploymentId: deployment._id,
    customerId: deployment.customerId,
    transporterId: deployment.transporterId || null,
    attendanceDate,
    dateKey,
    status,
    actualVehicleId: entry.actualVehicleId || deployment.primaryVehicleId || null,
    driverId: entry.driverId || deployment.driverId || null,
    startTime: isNonWorking ? '' : entry.startTime || '',
    endTime: isNonWorking ? '' : entry.endTime || '',
    dutyHours: entry.dutyHours !== undefined ? Number(entry.dutyHours) : dutyHours,
    extraHours: entry.extraHours !== undefined ? Number(entry.extraHours) : extraHours,
    startKm: isNonWorking ? null : startKm,
    endKm: isNonWorking ? null : endKm,
    totalKm,
    penaltyAmount: roundCurrency(entry.penaltyAmount || 0),
    remarks: String(entry.remarks || '').trim(),
    proofUrls: Array.isArray(entry.proofUrls) ? entry.proofUrls : [],
    verifiedBy: userId,
  };
};

// Daily list (all deployments for a given date, merged with existing logs + previous endKm for odometer continuity)
router.get(
  '/daily',
  authenticate,
  checkPermission('attendance', 'view'),
  asyncHandler(async (req, res) => {
    const dateKey = toDateKey(req.query.date || new Date());
    const { city, customerId, transporterId } = req.query;

    const depFilter = { tenant: req.tenant, status: { $in: ['active', 'paused'] } };
    if (city) depFilter.city = { $regex: city, $options: 'i' };
    if (customerId) depFilter.customerId = customerId;
    if (transporterId) depFilter.transporterId = transporterId;

    const deployments = await Deployment.find(depFilter)
      .populate({ path: 'customerId', select: 'customerName' })
      .populate({ path: 'transporterId', select: 'transportName' })
      .populate({ path: 'primaryVehicleId', select: 'vehicleNo vehicleType currentOdometer' })
      .populate({ path: 'driverId', select: 'driverName driverCellNo' })
      .sort({ deploymentCode: 1 })
      .lean();

    const deploymentIds = deployments.map((d) => d._id);

    const [logs, prevLogs] = await Promise.all([
      AttendanceLog.find({ tenant: req.tenant, dateKey, deploymentId: { $in: deploymentIds } })
        .populate({ path: 'actualVehicleId', select: 'vehicleNo vehicleType' })
        .populate({ path: 'driverId', select: 'driverName' })
        .lean(),
      AttendanceLog.aggregate([
        {
          $match: {
            tenant: req.tenant,
            deploymentId: { $in: deploymentIds },
            dateKey: { $lt: dateKey },
            endKm: { $ne: null },
          },
        },
        { $sort: { dateKey: -1 } },
        {
          $group: {
            _id: '$deploymentId',
            lastEndKm: { $first: '$endKm' },
            lastDateKey: { $first: '$dateKey' },
          },
        },
      ]),
    ]);

    const logMap = new Map(logs.map((l) => [String(l.deploymentId), l]));
    const prevMap = new Map(prevLogs.map((p) => [String(p._id), p]));

    const rows = deployments.map((dep) => {
      const existing = logMap.get(String(dep._id)) || null;
      const prev = prevMap.get(String(dep._id)) || null;
      return {
        deployment: dep,
        log: existing,
        previousEndKm: prev?.lastEndKm ?? dep.primaryVehicleId?.currentOdometer ?? null,
        previousDateKey: prev?.lastDateKey || null,
      };
    });

    return res.status(200).json({ dateKey, rows });
  })
);

// Monthly matrix (deployments × days)
router.get(
  '/matrix',
  authenticate,
  checkPermission('attendance', 'view'),
  asyncHandler(async (req, res) => {
    const now = new Date();
    const month = String(req.query.month || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
    const [yearStr, monStr] = month.split('-');
    const year = Number(yearStr);
    const mon = Number(monStr);
    const daysInMonth = new Date(year, mon, 0).getDate();
    const startKey = `${year}-${String(mon).padStart(2, '0')}-01`;
    const endKey = `${year}-${String(mon).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;

    const { city, customerId, transporterId } = req.query;
    const depFilter = { tenant: req.tenant };
    if (city) depFilter.city = { $regex: city, $options: 'i' };
    if (customerId) depFilter.customerId = customerId;
    if (transporterId) depFilter.transporterId = transporterId;

    const deployments = await Deployment.find(depFilter)
      .populate({ path: 'customerId', select: 'customerName' })
      .populate({ path: 'transporterId', select: 'transportName' })
      .populate({ path: 'primaryVehicleId', select: 'vehicleNo vehicleType' })
      .sort({ deploymentCode: 1 })
      .lean();

    const deploymentIds = deployments.map((d) => d._id);
    const logs = await AttendanceLog.find({
      tenant: req.tenant,
      deploymentId: { $in: deploymentIds },
      dateKey: { $gte: startKey, $lte: endKey },
    }).lean();

    const byDep = new Map();
    logs.forEach((log) => {
      const k = String(log.deploymentId);
      if (!byDep.has(k)) byDep.set(k, {});
      byDep.get(k)[log.dateKey] = log;
    });

    const matrix = deployments.map((dep) => {
      const dayLogs = byDep.get(String(dep._id)) || {};
      const values = Object.values(dayLogs);
      const summary = values.reduce(
        (acc, l) => {
          if (l.status === ATTENDANCE_STATUSES.PRESENT) acc.present += 1;
          else if (l.status === ATTENDANCE_STATUSES.ABSENT) acc.absent += 1;
          else if (l.status === ATTENDANCE_STATUSES.HALF_DAY) acc.halfDay += 1;
          else if (l.status === ATTENDANCE_STATUSES.REPLACEMENT) acc.replacement += 1;
          else if (l.status === ATTENDANCE_STATUSES.BREAKDOWN) acc.breakdown += 1;
          else if (l.status === ATTENDANCE_STATUSES.WEEK_OFF) acc.weekOff += 1;
          acc.totalKm = roundCurrency(acc.totalKm + (Number(l.totalKm) || 0));
          acc.extraHours = roundCurrency(acc.extraHours + (Number(l.extraHours) || 0));
          acc.penaltyAmount = roundCurrency(acc.penaltyAmount + (Number(l.penaltyAmount) || 0));
          return acc;
        },
        {
          present: 0,
          absent: 0,
          halfDay: 0,
          replacement: 0,
          breakdown: 0,
          weekOff: 0,
          totalKm: 0,
          extraHours: 0,
          penaltyAmount: 0,
        }
      );

      return { deployment: dep, days: dayLogs, summary };
    });

    return res.status(200).json({ month, daysInMonth, startKey, endKey, matrix });
  })
);

// Bulk daily upsert
router.post(
  '/bulk',
  authenticate,
  checkPermission('attendance', 'create'),
  asyncHandler(async (req, res) => {
    const { entries = [] } = req.body;
    if (!Array.isArray(entries) || entries.length === 0) {
      return res.status(400).json({ message: 'entries array is required' });
    }

    const depIds = [...new Set(entries.map((e) => e.deploymentId).filter(Boolean))];
    const deployments = await Deployment.find({ _id: { $in: depIds }, tenant: req.tenant }).lean();
    const depMap = new Map(deployments.map((d) => [String(d._id), d]));

    const ops = [];
    const odometerUpdates = new Map();

    for (const entry of entries) {
      const dep = depMap.get(String(entry.deploymentId));
      if (!dep) continue;

      const normalized = buildNormalizedEntry(entry, dep, req.tenant, req.user._id);
      if (normalized.startKm !== null && normalized.endKm !== null && normalized.endKm < normalized.startKm) {
        return res.status(400).json({
          message: `End KM cannot be less than Start KM for ${dep.deploymentCode} on ${normalized.dateKey}`,
        });
      }

      ops.push({
        updateOne: {
          filter: {
            tenant: req.tenant,
            deploymentId: dep._id,
            dateKey: normalized.dateKey,
          },
          update: { $set: normalized },
          upsert: true,
        },
      });

      if (normalized.actualVehicleId && normalized.endKm !== null) {
        const vKey = String(normalized.actualVehicleId);
        const existing = odometerUpdates.get(vKey) || 0;
        if (normalized.endKm > existing) odometerUpdates.set(vKey, normalized.endKm);
      }
    }

    if (ops.length > 0) {
      await AttendanceLog.bulkWrite(ops);
    }

    for (const [vehicleId, odometer] of odometerUpdates.entries()) {
      await Vehicle.updateOne(
        { _id: vehicleId, tenant: req.tenant, currentOdometer: { $lt: odometer } },
        { $set: { currentOdometer: odometer, currentOdometerUpdatedAt: new Date() } }
      );
    }

    return res.status(200).json({ savedCount: ops.length });
  })
);

// Single upsert (used by matrix cell modal)
router.put(
  '/',
  authenticate,
  checkPermission('attendance', 'update'),
  asyncHandler(async (req, res) => {
    const dep = await Deployment.findOne({
      _id: req.body.deploymentId,
      tenant: req.tenant,
    }).lean();
    if (!dep) return res.status(404).json({ message: 'Deployment not found' });

    const normalized = buildNormalizedEntry(req.body, dep, req.tenant, req.user._id);
    if (normalized.startKm !== null && normalized.endKm !== null && normalized.endKm < normalized.startKm) {
      return res.status(400).json({ message: 'End KM cannot be less than Start KM' });
    }

    const doc = await AttendanceLog.findOneAndUpdate(
      { tenant: req.tenant, deploymentId: dep._id, dateKey: normalized.dateKey },
      { $set: normalized },
      { new: true, upsert: true, runValidators: true }
    );

    if (normalized.actualVehicleId && normalized.endKm !== null) {
      await Vehicle.updateOne(
        { _id: normalized.actualVehicleId, tenant: req.tenant, currentOdometer: { $lt: normalized.endKm } },
        { $set: { currentOdometer: normalized.endKm, currentOdometerUpdatedAt: new Date() } }
      );
    }

    return res.status(200).json(doc);
  })
);

export default router;
