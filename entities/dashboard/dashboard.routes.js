import express from 'express';
import asyncHandler from 'express-async-handler';

import { authenticate } from '../../middlewares/auth.js';
import { roundCurrency } from '../../utils/format-utils.js';
import { toDateKey } from '../attendance/attendance.utils.js';
import Invoice from '../invoice/invoice.model.js';
import { INVOICE_STATUS } from '../invoice/invoice.constants.js';
import Deployment from '../deployment/deployment.model.js';
import AttendanceLog from '../attendance/attendance.model.js';
import VehicleRequest, { REQUEST_STATUSES } from '../vehicleRequest/vehicleRequest.model.js';
import TransporterPayment from '../transporterPayment/transporterPayment.model.js';
import { TRANSPORTER_PAYMENT_STATUS } from '../transporterPayment/transporterPayment.constants.js';

const router = express.Router();

router.get(
  '/overview',
  authenticate,
  asyncHandler(async (req, res) => {
    const todayKey = toDateKey(new Date());
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const [
      activeDeployments,
      openRequests,
      todayLogs,
      unbilledCustomerDays,
      unbilledVendorDays,
      monthInvoices,
      monthPayments,
    ] = await Promise.all([
      Deployment.countDocuments({ tenant: req.tenant, status: 'active' }),
      VehicleRequest.countDocuments({
        tenant: req.tenant,
        status: { $in: [REQUEST_STATUSES.OPEN, REQUEST_STATUSES.PARTIALLY_FULFILLED] },
      }),
      AttendanceLog.find({ tenant: req.tenant, dateKey: todayKey }).select('status totalKm').lean(),
      AttendanceLog.countDocuments({ tenant: req.tenant, customerInvoiceId: null }),
      AttendanceLog.countDocuments({ tenant: req.tenant, transporterPaymentId: null }),
      Invoice.find({
        tenant: req.tenant,
        invoiceStatus: { $ne: INVOICE_STATUS.CANCELLED },
        issueDate: { $gte: monthStart },
      })
        .select('subtotal netTotal totalReceived lines')
        .lean(),
      TransporterPayment.find({
        tenant: req.tenant,
        status: { $ne: TRANSPORTER_PAYMENT_STATUS.CANCELLED },
        issueDate: { $gte: monthStart },
      })
        .select('subtotal netPayable lines')
        .lean(),
    ]);

    const todaySummary = todayLogs.reduce(
      (acc, l) => {
        acc[l.status] = (acc[l.status] || 0) + 1;
        acc.totalKm = roundCurrency(acc.totalKm + (Number(l.totalKm) || 0));
        return acc;
      },
      { present: 0, absent: 0, half_day: 0, replacement: 0, breakdown: 0, week_off: 0, totalKm: 0 }
    );

    const monthRevenue = roundCurrency(monthInvoices.reduce((a, i) => a + (i.subtotal || 0), 0));
    const monthVendorCost = roundCurrency(monthPayments.reduce((a, p) => a + (p.subtotal || 0), 0));
    const monthMargin = roundCurrency(monthRevenue - monthVendorCost);
    const pendingReceivable = roundCurrency(
      monthInvoices.reduce((a, i) => a + Math.max(0, (i.netTotal || 0) - (i.totalReceived || 0)), 0)
    );

    // Per-deployment margin rollup across month invoices & payments
    const depMarginMap = new Map();
    monthInvoices.forEach((inv) => {
      (inv.lines || []).forEach((l) => {
        const key = l.deploymentCode || l.vehicleNo;
        if (!key) return;
        const entry = depMarginMap.get(key) || {
          deploymentCode: l.deploymentCode || '',
          vehicleNo: l.vehicleNo,
          revenue: 0,
          cost: 0,
        };
        entry.revenue = roundCurrency(entry.revenue + (l.lineTotal || 0));
        depMarginMap.set(key, entry);
      });
    });
    monthPayments.forEach((pay) => {
      (pay.lines || []).forEach((l) => {
        const key = l.deploymentCode || l.vehicleNo;
        if (!key) return;
        const entry = depMarginMap.get(key) || {
          deploymentCode: l.deploymentCode || '',
          vehicleNo: l.vehicleNo,
          revenue: 0,
          cost: 0,
        };
        entry.cost = roundCurrency(entry.cost + (l.lineTotal || 0));
        depMarginMap.set(key, entry);
      });
    });

    const deploymentMargins = Array.from(depMarginMap.values()).map((row) => ({
      ...row,
      margin: roundCurrency(row.revenue - row.cost),
    }));

    return res.status(200).json({
      activeDeployments,
      openRequests,
      todayKey,
      todayMarked: todayLogs.length,
      todaySummary,
      unbilledCustomerDays,
      unbilledVendorDays,
      monthRevenue,
      monthVendorCost,
      monthMargin,
      pendingReceivable,
      deploymentMargins,
    });
  })
);

export default router;
