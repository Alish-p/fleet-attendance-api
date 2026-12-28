import { roundCurrency } from './format-utils.js';

const normalize = (value) => String(value || '').trim().toLowerCase();

/**
 * Computes billable days equivalent from daily attendance counts.
 */
export const computeBillableDays = ({
  daysPresent = 0,
  daysReplacement = 0,
  daysWeekOff = 0,
  daysHalf = 0,
}) => roundCurrency(Number(daysPresent) + Number(daysReplacement) + Number(daysWeekOff) + Number(daysHalf) * 0.5);

/**
 * Picks the lowest total-cost slab matching vehicleType and shiftHours (with fallback).
 */
export const selectBestSlab = ({
  slabs = [],
  vehicleType = '',
  shiftHours = 0,
  actualKm = 0,
  extraHours = 0,
  billableDays = null,
  billingBasis = 'full',
}) => {
  if (!Array.isArray(slabs) || slabs.length === 0) return null;

  const targetType = normalize(vehicleType);
  const typeMatches = targetType
    ? slabs.filter((s) => normalize(s.vehicleType) === targetType)
    : slabs;

  const poolByType = typeMatches.length > 0 ? typeMatches : slabs;
  const shiftMatches = shiftHours
    ? poolByType.filter((s) => Number(s.contractHours) === Number(shiftHours))
    : poolByType;

  const candidates = shiftMatches.length > 0 ? shiftMatches : poolByType;

  let best = null;
  let bestTotal = Number.POSITIVE_INFINITY;

  candidates.forEach((slab) => {
    const computed = computeMonthlySlabLine({
      ...slab,
      actualKm,
      extraHours,
      billableDays,
      billingBasis,
    });
    if (computed.lineTotal < bestTotal) {
      bestTotal = computed.lineTotal;
      best = slab;
    }
  });

  return best;
};

/**
 * Computes one monthly slab billing line from slab terms + attendance aggregates.
 */
export const computeMonthlySlabLine = (line) => {
  const monthlyDays = Number(line.monthlyDays) || 30;
  const contractHours = Number(line.contractHours) || 0;
  const monthlyKm = Number(line.monthlyKm) || 0;
  const baseRate = roundCurrency(line.baseRate);
  const extraKmRate = Number(line.extraKmRate) || 0;
  const extraHourRate = Number(line.extraHourRate) || 0;
  const actualKm = roundCurrency(line.actualKm || 0);
  const loggedHours = roundCurrency(line.loggedHours || 0);
  const extraHours = roundCurrency(line.extraHours || 0);
  const penaltyAmount = roundCurrency(line.penaltyAmount || 0);
  const billingBasis = line.billingBasis === 'prorata' ? 'prorata' : 'full';
  const billableDays =
    line.billableDays === null || line.billableDays === undefined
      ? monthlyDays
      : Number(line.billableDays);

  const effectiveBaseRate =
    billingBasis === 'prorata'
      ? roundCurrency((baseRate * Math.max(0, billableDays)) / monthlyDays)
      : baseRate;

  const effectiveMonthlyKm =
    billingBasis === 'prorata'
      ? roundCurrency((monthlyKm * Math.max(0, billableDays)) / monthlyDays)
      : monthlyKm;

  const extraKm = Math.max(0, roundCurrency(actualKm - effectiveMonthlyKm));
  const extraKmAmount = roundCurrency(extraKm * extraKmRate);
  const extraHourAmount = roundCurrency(extraHours * extraHourRate);
  const lineTotal = roundCurrency(
    Math.max(0, effectiveBaseRate + extraKmAmount + extraHourAmount - penaltyAmount)
  );

  return {
    deploymentId: line.deploymentId || null,
    deploymentCode: String(line.deploymentCode || '').trim(),
    vehicleId: line.vehicleId || null,
    vehicleNo: String(line.vehicleNo || '').trim().toUpperCase(),
    vehicleType: String(line.vehicleType || '').trim(),
    billingBasis,
    monthlyDays,
    billableDays,
    contractHours,
    monthlyKm,
    effectiveMonthlyKm,
    baseRate,
    effectiveBaseRate,
    extraKmRate,
    extraHourRate,
    actualKm,
    loggedHours,
    extraKm,
    extraHours,
    extraKmAmount,
    extraHourAmount,
    penaltyAmount,
    lineTotal,
    remarks: String(line.remarks || '').trim(),
  };
};

/**
 * Calculates shift duty hours and daily extra hours handling overnight shifts.
 */
export const computeDutyAndExtraHours = ({ startTime, endTime, shiftHours = 12 }) => {
  if (!startTime || !endTime) {
    return { dutyHours: 0, extraHours: 0 };
  }

  const [sh, sm] = String(startTime).split(':').map(Number);
  const [eh, em] = String(endTime).split(':').map(Number);

  if ([sh, sm, eh, em].some((n) => !Number.isFinite(n))) {
    return { dutyHours: 0, extraHours: 0 };
  }

  let startMins = sh * 60 + sm;
  let endMins = eh * 60 + em;
  if (endMins < startMins) {
    endMins += 24 * 60;
  }

  const dutyHours = roundCurrency((endMins - startMins) / 60);
  const extraHours = Math.max(0, roundCurrency(dutyHours - Number(shiftHours || 0)));

  return { dutyHours, extraHours };
};
