import express from 'express';
import mongoose from 'mongoose';
import asyncHandler from 'express-async-handler';

import pagination from '../../middlewares/pagination.js';
import { roundCurrency } from '../../utils/format-utils.js';
import { getMonthDateRange } from '../../utils/date-utils.js';
import { calculateTaxBreakup } from '../../utils/tax-utils.js';
import { selectBestSlab, computeMonthlySlabLine } from '../../utils/slab-utils.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';
import Tenant from '../tenant/tenant.model.js';
import Contract from '../contract/contract.model.js';
import Transporter from '../transporter/transporter.model.js';
import AttendanceLog from '../attendance/attendance.model.js';
import { aggregateDeploymentsForBilling } from '../attendance/attendance.utils.js';
import TransporterAdvance from '../transporterAdvance/transporterAdvance.model.js';
import { ADVANCE_STATUSES } from '../transporterAdvance/transporterAdvance.constants.js';
import TransporterPayment from './transporterPayment.model.js';
import { getTaxTypeMeta, TRANSPORTER_PAYMENT_STATUS } from './transporterPayment.constants.js';

const router = express.Router();

router.get(
  '/monthly-slab-summary',
  authenticate,
  checkPermission('transporterPayment', 'view'),
  asyncHandler(async (req, res) => {
    const { transporterId, startDate, endDate, contractId } = req.query;
    if (!transporterId || !startDate || !endDate) {
      return res
        .status(400)
        .json({ message: 'transporterId, startDate, and endDate are required' });
    }

    const [contract, pendingAdvances] = await Promise.all([
      contractId
        ? Contract.findOne({ _id: contractId, tenant: req.tenant }).lean()
        : Contract.findOne({
            tenant: req.tenant,
            partyType: 'transporter',
            transporterId,
            status: 'active',
          })
            .sort({ effectiveFrom: -1 })
            .lean(),
      TransporterAdvance.find({
        tenant: req.tenant,
        transporterId,
        status: ADVANCE_STATUSES.PENDING,
      })
        .populate({ path: 'vehicleId', select: 'vehicleNo' })
        .sort({ date: 1 })
        .lean(),
    ]);

    const { deployments, totalLogs } = await aggregateDeploymentsForBilling({
      tenant: req.tenant,
      partyField: 'transporterId',
      partyId: transporterId,
      billedField: 'transporterPaymentId',
      startDate,
      endDate,
      extraHourBasis: contract?.extraHourBasis || 'daily',
    });

    const suggestedLines = deployments.map((dep) => {
      const billingBasis = contract?.billingBasis || 'full';
      const bestSlab = selectBestSlab({
        slabs: contract?.slabs || [],
        vehicleType: dep.vehicleType,
        shiftHours: dep.shiftHours,
        actualKm: dep.totalKm,
        extraHours: dep.extraHours,
        billableDays: dep.billableDays,
        billingBasis,
      });

      const computed = bestSlab
        ? computeMonthlySlabLine({
            ...bestSlab,
            deploymentId: dep.deploymentId,
            deploymentCode: dep.deploymentCode,
            vehicleId: dep.vehicleId,
            vehicleNo: dep.vehicleNo,
            vehicleType: dep.vehicleType,
            billingBasis,
            billableDays: dep.billableDays,
            actualKm: dep.totalKm,
            loggedHours: dep.loggedHours,
            extraHours: dep.extraHours,
            penaltyAmount: dep.penaltyAmount,
          })
        : {
            deploymentId: dep.deploymentId,
            deploymentCode: dep.deploymentCode,
            vehicleId: dep.vehicleId,
            vehicleNo: dep.vehicleNo,
            vehicleType: dep.vehicleType,
            billingBasis,
            monthlyDays: dep.monthlyDays,
            billableDays: dep.billableDays,
            contractHours: dep.shiftHours,
            monthlyKm: 0,
            effectiveMonthlyKm: 0,
            baseRate: 0,
            effectiveBaseRate: 0,
            extraKmRate: 0,
            extraHourRate: 0,
            actualKm: dep.totalKm,
            loggedHours: dep.loggedHours,
            extraKm: 0,
            extraHours: dep.extraHours,
            extraKmAmount: 0,
            extraHourAmount: 0,
            penaltyAmount: dep.penaltyAmount,
            lineTotal: 0,
            remarks: '',
          };

      return {
        ...computed,
        daysPresent: dep.daysPresent,
        daysAbsent: dep.daysAbsent,
        daysHalf: dep.daysHalf,
        daysReplacement: dep.daysReplacement,
        daysBreakdown: dep.daysBreakdown,
        daysWeekOff: dep.daysWeekOff,
        logCount: dep.logCount,
        missingKmCount: dep.missingKmCount,
        attendanceLogIds: dep.attendanceLogIds,
        city: dep.city,
        hub: dep.hub,
      };
    });

    const totalPendingAdvances = roundCurrency(
      pendingAdvances.reduce((acc, adv) => acc + (Number(adv.amount) || 0), 0)
    );

    return res.status(200).json({
      contract,
      deployments: suggestedLines,
      totalLogs,
      pendingAdvances: pendingAdvances.map((adv) => ({
        advanceId: adv._id,
        deploymentId: adv.deploymentId || null,
        vehicleNo: adv.vehicleId?.vehicleNo || '',
        advanceType: adv.advanceType,
        amount: adv.amount,
        date: adv.date,
        remarks: adv.remarks || '',
      })),
      totalPendingAdvances,
    });
  })
);

router.get(
  '/',
  authenticate,
  checkPermission('transporterPayment', 'view'),
  pagination,
  asyncHandler(async (req, res) => {
    const { transporterId, status, search, month } = req.query;
    const filter = { tenant: req.tenant };
    if (transporterId) filter.transporterId = transporterId;
    if (status) filter.status = status;
    if (search) filter.paymentNo = { $regex: search, $options: 'i' };
    const monthRange = getMonthDateRange(month);
    if (monthRange) {
      filter['billingPeriod.startDate'] = { $lte: monthRange.end };
      filter['billingPeriod.endDate'] = { $gte: monthRange.start };
    }

    const { limit, skip, page, rowsPerPage } = req.pagination;
    const [results, total] = await Promise.all([
      TransporterPayment.find(filter)
        .populate({ path: 'transporterId', select: 'transportName gstNo state' })
        .populate({ path: 'contractId', select: 'contractNo title city' })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      TransporterPayment.countDocuments(filter),
    ]);

    return res.status(200).json({ results, total, page, rowsPerPage });
  })
);

router.get(
  '/:id',
  authenticate,
  checkPermission('transporterPayment', 'view'),
  asyncHandler(async (req, res) => {
    const doc = await TransporterPayment.findOne({ _id: req.params.id, tenant: req.tenant })
      .populate({ path: 'transporterId' })
      .populate({ path: 'contractId', select: 'contractNo title city hub billingBasis' })
      .populate({
        path: 'paidAttendanceIds',
        populate: [
          { path: 'actualVehicleId', select: 'vehicleNo' },
          { path: 'deploymentId', select: 'deploymentCode' },
        ],
        options: { sort: { dateKey: 1 } },
      })
      .lean();
    if (!doc) return res.status(404).json({ message: 'Transporter payment not found' });
    return res.status(200).json(doc);
  })
);

router.post(
  '/monthly-slab',
  authenticate,
  checkPermission('transporterPayment', 'create'),
  asyncHandler(async (req, res) => {
    const {
      transporterId,
      contractId,
      billingPeriod,
      issueDate,
      taxType,
      tdsPercentage,
      lines = [],
      advanceIds,
      additionalCharges = [],
      notes = '',
    } = req.body;

    if (!transporterId || !billingPeriod?.startDate || !billingPeriod?.endDate || lines.length === 0) {
      return res.status(400).json({
        message:
          'transporterId, billingPeriod (startDate, endDate), and at least one line are required',
      });
    }

    const session = await mongoose.startSession();
    session.startTransaction();
    try {
      // Run sequentially: MongoDB does not support parallel operations on one transaction session.
      const tenant = await Tenant.findById(req.tenant).session(session);
      const transporter = await Transporter.findOne({
        _id: transporterId,
        tenant: req.tenant,
      }).session(session);

      if (!tenant || !transporter) {
        await session.abortTransaction();
        return res.status(404).json({ message: 'Tenant or transporter not found' });
      }

      const submittedAttendanceIds = [
        ...new Set(lines.flatMap((line) => line.attendanceLogIds || []).map(String)),
      ];

      let verifiedAttendanceIds = [];
      if (submittedAttendanceIds.length > 0) {
        const unpaidLogs = await AttendanceLog.find({
          _id: { $in: submittedAttendanceIds },
          tenant: req.tenant,
          transporterId,
          transporterPaymentId: null,
        })
          .select('_id')
          .session(session)
          .lean();

        if (unpaidLogs.length !== submittedAttendanceIds.length) {
          await session.abortTransaction();
          return res.status(409).json({
            message: 'One or more attendance logs are already billed or do not belong to this transporter',
          });
        }
        verifiedAttendanceIds = unpaidLogs.map((l) => l._id);
      }

      const advFilter = {
        tenant: req.tenant,
        transporterId,
        status: ADVANCE_STATUSES.PENDING,
      };
      if (Array.isArray(advanceIds)) {
        advFilter._id = { $in: advanceIds };
      }
      const pendingAdvances = await TransporterAdvance.find(advFilter)
        .populate({ path: 'vehicleId', select: 'vehicleNo' })
        .session(session)
        .lean();

      const recoveredAdvances = pendingAdvances.map((adv) => ({
        advanceId: adv._id,
        deploymentId: adv.deploymentId || null,
        vehicleNo: adv.vehicleId?.vehicleNo || '',
        advanceType: adv.advanceType,
        amount: roundCurrency(adv.amount),
        date: adv.date,
        remarks: adv.remarks || '',
      }));
      const totalAdvances = roundCurrency(
        recoveredAdvances.reduce((acc, adv) => acc + adv.amount, 0)
      );

      const computedLines = lines.map((line) => ({
        ...computeMonthlySlabLine(line),
        attendanceLogIds: line.attendanceLogIds || [],
      }));

      const subtotal = roundCurrency(computedLines.reduce((acc, l) => acc + l.lineTotal, 0));
      const cleanCharges = additionalCharges
        .filter((c) => c?.label && Number.isFinite(Number(c.amount)))
        .map((c) => ({ label: String(c.label).trim(), amount: roundCurrency(c.amount) }));
      const additionalChargesTotal = roundCurrency(
        cleanCharges.reduce((acc, c) => acc + c.amount, 0)
      );

      const resolvedTaxType =
        taxType || transporter.taxType || tenant.config?.transporterPayment?.defaultTaxType;
      const taxMeta = getTaxTypeMeta(resolvedTaxType);
      // GST & TDS are computed on gross freight amount (before advance recovery)
      const taxBreakup = calculateTaxBreakup({
        taxableAmount: subtotal,
        taxTypeMeta: taxMeta,
        tenantState: tenant.legalInfo?.registeredState || tenant.address?.state,
        partyState: transporter.state,
      });

      const resolvedTdsPct =
        tdsPercentage !== undefined && tdsPercentage !== null
          ? Number(tdsPercentage)
          : Number(transporter.tdsPercentage ?? tenant.config?.transporterPayment?.defaultTdsPercentage ?? 0);
      const tdsAmount = roundCurrency((subtotal * Math.max(0, resolvedTdsPct)) / 100);

      const netPayable = roundCurrency(
        subtotal + taxBreakup.payableTax + additionalChargesTotal - tdsAmount - totalAdvances
      );

      const [payment] = await TransporterPayment.create(
        [
          {
            transporterId,
            contractId: contractId || null,
            billingPeriod: {
              startDate: new Date(billingPeriod.startDate),
              endDate: new Date(billingPeriod.endDate),
            },
            issueDate: issueDate ? new Date(issueDate) : new Date(),
            taxType: taxMeta.value,
            tdsPercentage: resolvedTdsPct,
            lines: computedLines,
            paidAttendanceIds: verifiedAttendanceIds,
            recoveredAdvances,
            additionalCharges: cleanCharges,
            subtotal,
            totalAdvances,
            additionalChargesTotal,
            tdsAmount,
            taxBreakup: {
              cgst: taxBreakup.cgst,
              sgst: taxBreakup.sgst,
              igst: taxBreakup.igst,
            },
            totalTax: taxBreakup.totalTax,
            netPayable,
            notes,
            createdBy: req.user._id,
            tenant: req.tenant,
          },
        ],
        { session }
      );

      if (verifiedAttendanceIds.length > 0) {
        await AttendanceLog.updateMany(
          { _id: { $in: verifiedAttendanceIds }, tenant: req.tenant },
          { $set: { transporterPaymentId: payment._id } },
          { session }
        );
      }

      if (recoveredAdvances.length > 0) {
        await TransporterAdvance.updateMany(
          { _id: { $in: recoveredAdvances.map((a) => a.advanceId) }, tenant: req.tenant },
          {
            $set: {
              status: ADVANCE_STATUSES.RECOVERED,
              transporterPaymentId: payment._id,
            },
          },
          { session }
        );
      }

      await session.commitTransaction();
      return res.status(201).json(payment);
    } catch (error) {
      if (session.inTransaction()) {
        await session.abortTransaction().catch((abortError) => {
          console.error({ error: abortError }, 'Failed to abort transporter payment transaction');
        });
      }
      throw error;
    } finally {
      await session.endSession();
    }
  })
);

router.post(
  '/:id/mark-paid',
  authenticate,
  checkPermission('transporterPayment', 'update'),
  asyncHandler(async (req, res) => {
    const payment = await TransporterPayment.findOne({ _id: req.params.id, tenant: req.tenant });
    if (!payment) return res.status(404).json({ message: 'Transporter payment not found' });
    if (payment.status === TRANSPORTER_PAYMENT_STATUS.CANCELLED) {
      return res.status(400).json({ message: 'Cancelled payment cannot be marked paid' });
    }
    payment.status = TRANSPORTER_PAYMENT_STATUS.PAID;
    payment.paidDate = req.body.paidDate ? new Date(req.body.paidDate) : new Date();
    payment.transactionId = req.body.transactionId || payment.transactionId;
    await payment.save();
    return res.status(200).json(payment);
  })
);

const rollbackPaymentLinks = async ({ payment, tenant, session }) => {
  if (payment.paidAttendanceIds?.length > 0) {
    await AttendanceLog.updateMany(
      { _id: { $in: payment.paidAttendanceIds }, tenant },
      { $set: { transporterPaymentId: null } },
      { session }
    );
  }
  if (payment.recoveredAdvances?.length > 0) {
    await TransporterAdvance.updateMany(
      {
        _id: { $in: payment.recoveredAdvances.map((a) => a.advanceId) },
        tenant,
      },
      {
        $set: {
          status: ADVANCE_STATUSES.PENDING,
          transporterPaymentId: null,
        },
      },
      { session }
    );
  }
};

router.post(
  '/:id/cancel',
  authenticate,
  checkPermission('transporterPayment', 'update'),
  asyncHandler(async (req, res) => {
    const session = await mongoose.startSession();
    session.startTransaction();
    try {
      const payment = await TransporterPayment.findOne({
        _id: req.params.id,
        tenant: req.tenant,
      }).session(session);
      if (!payment) {
        await session.abortTransaction();
        return res.status(404).json({ message: 'Transporter payment not found' });
      }
      if (payment.status === TRANSPORTER_PAYMENT_STATUS.CANCELLED) {
        await session.abortTransaction();
        return res.status(400).json({ message: 'Payment is already cancelled' });
      }
      payment.status = TRANSPORTER_PAYMENT_STATUS.CANCELLED;
      payment.cancellationRemarks = req.body.remarks || '';
      await payment.save({ session });
      await rollbackPaymentLinks({ payment, tenant: req.tenant, session });
      await session.commitTransaction();
      return res.status(200).json(payment);
    } catch (error) {
      if (session.inTransaction()) {
        await session.abortTransaction().catch((abortError) => {
          console.error({ error: abortError }, 'Failed to abort transporter payment cancel transaction');
        });
      }
      throw error;
    } finally {
      await session.endSession();
    }
  })
);

router.delete(
  '/:id',
  authenticate,
  checkPermission('transporterPayment', 'delete'),
  asyncHandler(async (req, res) => {
    const session = await mongoose.startSession();
    session.startTransaction();
    try {
      const payment = await TransporterPayment.findOne({
        _id: req.params.id,
        tenant: req.tenant,
      }).session(session);
      if (!payment) {
        await session.abortTransaction();
        return res.status(404).json({ message: 'Transporter payment not found' });
      }
      await rollbackPaymentLinks({ payment, tenant: req.tenant, session });
      await payment.deleteOne({ session });
      await session.commitTransaction();
      return res.status(200).json({ message: 'Transporter payment deleted and links rolled back' });
    } catch (error) {
      if (session.inTransaction()) {
        await session.abortTransaction().catch((abortError) => {
          console.error({ error: abortError }, 'Failed to abort transporter payment delete transaction');
        });
      }
      throw error;
    } finally {
      await session.endSession();
    }
  })
);

export default router;
