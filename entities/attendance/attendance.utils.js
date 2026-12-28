import AttendanceLog, { ATTENDANCE_STATUSES } from './attendance.model.js';
import { roundCurrency } from '../../utils/format-utils.js';
import { computeBillableDays } from '../../utils/slab-utils.js';

/**
 * Formats a JS Date or ISO string into canonical YYYY-MM-DD key.
 */
export const toDateKey = (value) => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  const d = new Date(value);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Aggregates attendance logs by deploymentId for billing summaries (Customer or Transporter).
 */
export const aggregateDeploymentsForBilling = async ({
  tenant,
  partyField, // 'customerId' | 'transporterId'
  partyId,
  billedField, // 'customerInvoiceId' | 'transporterPaymentId'
  startDate,
  endDate,
  extraHourBasis = 'daily',
}) => {
  const startKey = toDateKey(startDate);
  const endKey = toDateKey(endDate);

  const logs = await AttendanceLog.find({
    tenant,
    [partyField]: partyId,
    [billedField]: null,
    dateKey: { $gte: startKey, $lte: endKey },
  })
    .populate({
      path: 'deploymentId',
      select:
        'deploymentCode billedVehicleType vendorVehicleType city hub shiftHours monthlyDays primaryVehicleId customerContractId transporterContractId',
      populate: { path: 'primaryVehicleId', select: 'vehicleNo vehicleType' },
    })
    .populate({ path: 'actualVehicleId', select: 'vehicleNo vehicleType' })
    .sort({ dateKey: 1 })
    .lean();

  const grouped = new Map();

  logs.forEach((log) => {
    const dep = log.deploymentId;
    if (!dep?._id) return;
    const key = String(dep._id);

    if (!grouped.has(key)) {
      grouped.set(key, {
        deploymentId: dep._id,
        deploymentCode: dep.deploymentCode,
        city: dep.city,
        hub: dep.hub,
        shiftHours: dep.shiftHours || 12,
        monthlyDays: dep.monthlyDays || 30,
        vehicleId: dep.primaryVehicleId?._id || null,
        vehicleNo: dep.primaryVehicleId?.vehicleNo || '',
        vehicleType:
          partyField === 'transporterId'
            ? dep.vendorVehicleType || dep.billedVehicleType
            : dep.billedVehicleType,
        customerContractId: dep.customerContractId || null,
        transporterContractId: dep.transporterContractId || null,
        logCount: 0,
        daysPresent: 0,
        daysAbsent: 0,
        daysHalf: 0,
        daysReplacement: 0,
        daysBreakdown: 0,
        daysWeekOff: 0,
        totalKm: 0,
        loggedHours: 0,
        dailyExtraHours: 0,
        penaltyAmount: 0,
        missingKmCount: 0,
        attendanceLogIds: [],
      });
    }

    const bucket = grouped.get(key);
    bucket.logCount += 1;
    bucket.attendanceLogIds.push(log._id);

    if (log.status === ATTENDANCE_STATUSES.PRESENT) bucket.daysPresent += 1;
    else if (log.status === ATTENDANCE_STATUSES.ABSENT) bucket.daysAbsent += 1;
    else if (log.status === ATTENDANCE_STATUSES.HALF_DAY) bucket.daysHalf += 1;
    else if (log.status === ATTENDANCE_STATUSES.REPLACEMENT) bucket.daysReplacement += 1;
    else if (log.status === ATTENDANCE_STATUSES.BREAKDOWN) bucket.daysBreakdown += 1;
    else if (log.status === ATTENDANCE_STATUSES.WEEK_OFF) bucket.daysWeekOff += 1;

    if (
      [ATTENDANCE_STATUSES.PRESENT, ATTENDANCE_STATUSES.HALF_DAY, ATTENDANCE_STATUSES.REPLACEMENT].includes(
        log.status
      ) &&
      (log.startKm === null || log.endKm === null)
    ) {
      bucket.missingKmCount += 1;
    }

    bucket.totalKm = roundCurrency(bucket.totalKm + (Number(log.totalKm) || 0));
    bucket.loggedHours = roundCurrency(bucket.loggedHours + (Number(log.dutyHours) || 0));
    bucket.dailyExtraHours = roundCurrency(bucket.dailyExtraHours + (Number(log.extraHours) || 0));
    bucket.penaltyAmount = roundCurrency(bucket.penaltyAmount + (Number(log.penaltyAmount) || 0));
  });

  const deployments = Array.from(grouped.values()).map((bucket) => {
    const billableDays = computeBillableDays(bucket);
    const monthlyExtraHours = Math.max(
      0,
      roundCurrency(bucket.loggedHours - bucket.monthlyDays * bucket.shiftHours)
    );
    return {
      ...bucket,
      billableDays,
      extraHours: extraHourBasis === 'monthly' ? monthlyExtraHours : bucket.dailyExtraHours,
    };
  });

  return {
    deployments: deployments.sort((a, b) => a.deploymentCode.localeCompare(b.deploymentCode)),
    totalLogs: logs.length,
  };
};
