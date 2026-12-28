import { roundCurrency } from './format-utils.js';

const normalizeState = (state) => String(state || '').trim().toLowerCase();

/**
 * Shared GST breakup calculator matching Tranzit's Exempt / RCM / FCM rules.
 * For RCM, tax is shown in taxBreakup but NOT added to the payable invoice total.
 */
export const calculateTaxBreakup = ({ taxableAmount, taxTypeMeta, tenantState, partyState }) => {
  const safeTaxable = roundCurrency(taxableAmount);
  const rate = Number(taxTypeMeta?.rate) || 0;
  const mechanism = taxTypeMeta?.mechanism || 'exempt';

  if (mechanism === 'exempt' || rate <= 0 || safeTaxable <= 0) {
    return {
      cgst: { rate: 0, amount: 0 },
      sgst: { rate: 0, amount: 0 },
      igst: { rate: 0, amount: 0 },
      totalTax: 0,
      payableTax: 0,
      isIntraState: false,
    };
  }

  const isIntraState =
    Boolean(normalizeState(tenantState)) &&
    Boolean(normalizeState(partyState)) &&
    normalizeState(tenantState) === normalizeState(partyState);

  if (isIntraState) {
    const halfRate = roundCurrency(rate / 2);
    const cgstAmount = roundCurrency((safeTaxable * halfRate) / 100);
    const sgstAmount = roundCurrency((safeTaxable * halfRate) / 100);
    const totalTax = roundCurrency(cgstAmount + sgstAmount);
    return {
      cgst: { rate: halfRate, amount: cgstAmount },
      sgst: { rate: halfRate, amount: sgstAmount },
      igst: { rate: 0, amount: 0 },
      totalTax,
      payableTax: mechanism === 'fcm' ? totalTax : 0,
      isIntraState: true,
    };
  }

  const igstAmount = roundCurrency((safeTaxable * rate) / 100);
  return {
    cgst: { rate: 0, amount: 0 },
    sgst: { rate: 0, amount: 0 },
    igst: { rate, amount: igstAmount },
    totalTax: igstAmount,
    payableTax: mechanism === 'fcm' ? igstAmount : 0,
    isIntraState: false,
  };
};
