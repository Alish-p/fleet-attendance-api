import express from 'express';
import mongoose from 'mongoose';
import asyncHandler from 'express-async-handler';

import pagination from '../../middlewares/pagination.js';
import { roundCurrency } from '../../utils/format-utils.js';
import { calculateTaxBreakup } from '../../utils/tax-utils.js';
import { selectBestSlab, computeMonthlySlabLine } from '../../utils/slab-utils.js';
import { authenticate, checkPermission } from '../../middlewares/auth.js';
import Tenant from '../tenant/tenant.model.js';
import Customer from '../customer/customer.model.js';
import Contract from '../contract/contract.model.js';
import AttendanceLog from '../attendance/attendance.model.js';
import { aggregateDeploymentsForBilling } from '../attendance/attendance.utils.js';
import Invoice from './invoice.model.js';
import { INVOICE_STATUS, getTaxTypeMeta } from './invoice.constants.js';

const router = express.Router();

const getFinancialYearShort = (date) => {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const start = month >= 4 ? year : year - 1;
  return `${String(start).slice(-2)}-${String(start + 1).slice(-2)}`;
};

router.get(
  '/monthly-slab-summary',
  authenticate,
  checkPermission('invoice', 'view'),
  asyncHandler(async (req, res) => {
    const { customerId, startDate, endDate, contractId } = req.query;
    if (!customerId || !startDate || !endDate) {
      return res.status(400).json({ message: 'customerId, startDate, and endDate are required' });
    }

    const contract = contractId
      ? await Contract.findOne({ _id: contractId, tenant: req.tenant }).lean()
      : await Contract.findOne({
          tenant: req.tenant,
          partyType: 'customer',
          customerId,
          status: 'active',
        })
          .sort({ effectiveFrom: -1 })
          .lean();

    const { deployments, totalLogs } = await aggregateDeploymentsForBilling({
      tenant: req.tenant,
      partyField: 'customerId',
      partyId: customerId,
      billedField: 'customerInvoiceId',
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

    return res.status(200).json({
      contract,
      deployments: suggestedLines,
      totalLogs,
    });
  })
);

router.get(
  '/',
  authenticate,
  checkPermission('invoice', 'view'),
  pagination,
  asyncHandler(async (req, res) => {
    const { customerId, invoiceStatus, search } = req.query;
    const filter = { tenant: req.tenant };
    if (customerId) filter.customerId = customerId;
    if (invoiceStatus) filter.invoiceStatus = invoiceStatus;
    if (search) filter.invoiceNo = { $regex: search, $options: 'i' };

    const { limit, skip, page, rowsPerPage } = req.pagination;
    const [results, total] = await Promise.all([
      Invoice.find(filter)
        .populate({ path: 'customerId', select: 'customerName GSTNo state' })
        .populate({ path: 'contractId', select: 'contractNo title city' })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Invoice.countDocuments(filter),
    ]);

    return res.status(200).json({ results, total, page, rowsPerPage });
  })
);

router.get(
  '/:id',
  authenticate,
  checkPermission('invoice', 'view'),
  asyncHandler(async (req, res) => {
    const doc = await Invoice.findOne({ _id: req.params.id, tenant: req.tenant })
      .populate({ path: 'customerId' })
      .populate({ path: 'contractId', select: 'contractNo title city hub billingBasis' })
      .populate({ path: 'payments.paidBy', select: 'name' })
      .populate({
        path: 'invoicedAttendanceIds',
        populate: [
          { path: 'actualVehicleId', select: 'vehicleNo' },
          { path: 'deploymentId', select: 'deploymentCode' },
        ],
        options: { sort: { dateKey: 1 } },
      })
      .lean();
    if (!doc) return res.status(404).json({ message: 'Invoice not found' });
    return res.status(200).json(doc);
  })
);

router.post(
  '/monthly-slab',
  authenticate,
  checkPermission('invoice', 'create'),
  asyncHandler(async (req, res) => {
    const {
      customerId,
      contractId,
      billingPeriod,
      issueDate,
      dueDate,
      taxType,
      lines = [],
      additionalCharges = [],
      notes = '',
    } = req.body;

    if (!customerId || !billingPeriod?.startDate || !billingPeriod?.endDate || lines.length === 0) {
      return res.status(400).json({
        message: 'customerId, billingPeriod (startDate, endDate), and at least one line are required',
      });
    }

    const session = await mongoose.startSession();
    session.startTransaction();
    try {
      const [tenant, customer] = await Promise.all([
        Tenant.findById(req.tenant).session(session),
        Customer.findOneAndUpdate(
          { _id: customerId, tenant: req.tenant },
          { $inc: { currentInvoiceSerialNumber: 1 } },
          { new: false, session }
        ),
      ]);

      if (!tenant || !customer) {
        await session.abortTransaction();
        return res.status(404).json({ message: 'Tenant or customer not found' });
      }

      const submittedAttendanceIds = [
        ...new Set(lines.flatMap((line) => line.attendanceLogIds || []).map(String)),
      ];

      let verifiedAttendanceIds = [];
      if (submittedAttendanceIds.length > 0) {
        const unbilledLogs = await AttendanceLog.find({
          _id: { $in: submittedAttendanceIds },
          tenant: req.tenant,
          customerId,
          customerInvoiceId: null,
        })
          .select('_id')
          .session(session)
          .lean();

        if (unbilledLogs.length !== submittedAttendanceIds.length) {
          await session.abortTransaction();
          return res.status(409).json({
            message: 'One or more attendance logs are already invoiced or do not belong to this customer',
          });
        }
        verifiedAttendanceIds = unbilledLogs.map((l) => l._id);
      }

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

      const totalAmountBeforeTax = roundCurrency(Math.max(0, subtotal + additionalChargesTotal));
      const resolvedTaxType = taxType || customer.taxType || tenant.config?.invoice?.defaultTaxType;
      const taxMeta = getTaxTypeMeta(resolvedTaxType);
      const taxBreakup = calculateTaxBreakup({
        taxableAmount: totalAmountBeforeTax,
        taxTypeMeta: taxMeta,
        tenantState: tenant.legalInfo?.registeredState || tenant.address?.state,
        partyState: customer.state,
      });

      const netTotal = roundCurrency(totalAmountBeforeTax + taxBreakup.payableTax);
      const serial = customer.currentInvoiceSerialNumber || 1;
      const fy = getFinancialYearShort(issueDate || new Date());
      const invoiceNo = `${customer.invoicePrefix}/${fy}/${serial}${customer.invoiceSuffix || ''}`;

      const resolvedIssueDate = issueDate ? new Date(issueDate) : new Date();
      const resolvedDueDate = dueDate
        ? new Date(dueDate)
        : new Date(
            resolvedIssueDate.getTime() +
              (customer.invoiceDueInDays || tenant.config?.invoice?.defaultDueInDays || 10) *
                24 *
                60 *
                60 *
                1000
          );

      const [invoice] = await Invoice.create(
        [
          {
            invoiceNo,
            customerId,
            contractId: contractId || null,
            billingPeriod: {
              startDate: new Date(billingPeriod.startDate),
              endDate: new Date(billingPeriod.endDate),
            },
            issueDate: resolvedIssueDate,
            dueDate: resolvedDueDate,
            taxType: taxMeta.value,
            lines: computedLines,
            invoicedAttendanceIds: verifiedAttendanceIds,
            additionalCharges: cleanCharges,
            subtotal,
            additionalChargesTotal,
            totalAmountBeforeTax,
            taxBreakup: {
              cgst: taxBreakup.cgst,
              sgst: taxBreakup.sgst,
              igst: taxBreakup.igst,
            },
            totalTax: taxBreakup.totalTax,
            netTotal,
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
          { $set: { customerInvoiceId: invoice._id } },
          { session }
        );
      }

      await session.commitTransaction();
      return res.status(201).json(invoice);
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      session.endSession();
    }
  })
);

router.post(
  '/:id/payments',
  authenticate,
  checkPermission('invoice', 'update'),
  asyncHandler(async (req, res) => {
    const amount = roundCurrency(req.body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ message: 'Valid positive payment amount is required' });
    }

    const invoice = await Invoice.findOne({ _id: req.params.id, tenant: req.tenant });
    if (!invoice) return res.status(404).json({ message: 'Invoice not found' });
    if (invoice.invoiceStatus === INVOICE_STATUS.CANCELLED) {
      return res.status(400).json({ message: 'Cannot add payment to a cancelled invoice' });
    }

    invoice.payments.push({
      amount,
      date: req.body.date ? new Date(req.body.date) : new Date(),
      method: req.body.method || 'BankTransfer',
      referenceNo: req.body.referenceNo || '',
      remarks: req.body.remarks || '',
      paidBy: req.user._id,
    });
    invoice.totalReceived = roundCurrency(
      invoice.payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0)
    );
    invoice.invoiceStatus =
      invoice.totalReceived >= invoice.netTotal
        ? INVOICE_STATUS.RECEIVED
        : INVOICE_STATUS.PARTIAL_RECEIVED;

    await invoice.save();
    return res.status(200).json(invoice);
  })
);

router.post(
  '/:id/cancel',
  authenticate,
  checkPermission('invoice', 'update'),
  asyncHandler(async (req, res) => {
    const session = await mongoose.startSession();
    session.startTransaction();
    try {
      const invoice = await Invoice.findOne({ _id: req.params.id, tenant: req.tenant }).session(
        session
      );
      if (!invoice) {
        await session.abortTransaction();
        return res.status(404).json({ message: 'Invoice not found' });
      }
      if (invoice.invoiceStatus === INVOICE_STATUS.CANCELLED) {
        await session.abortTransaction();
        return res.status(400).json({ message: 'Invoice is already cancelled' });
      }

      invoice.invoiceStatus = INVOICE_STATUS.CANCELLED;
      invoice.cancellationRemarks = req.body.remarks || '';
      await invoice.save({ session });

      if (invoice.invoicedAttendanceIds?.length > 0) {
        await AttendanceLog.updateMany(
          { _id: { $in: invoice.invoicedAttendanceIds }, tenant: req.tenant },
          { $set: { customerInvoiceId: null } },
          { session }
        );
      }

      await session.commitTransaction();
      return res.status(200).json(invoice);
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      session.endSession();
    }
  })
);

export default router;
