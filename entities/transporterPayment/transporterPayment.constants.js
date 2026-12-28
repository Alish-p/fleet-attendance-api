export const TRANSPORTER_PAYMENT_STATUS = {
  GENERATED: 'generated',
  PAID: 'paid',
  CANCELLED: 'cancelled',
};

export const TAX_TYPE = {
  EXEMPT_0: 'EXEMPT_0',
  RCM_5: 'RCM_5',
  RCM_18: 'RCM_18',
  FCM_5: 'FCM_5',
  FCM_18: 'FCM_18',
};

export const TAX_TYPE_META = {
  [TAX_TYPE.EXEMPT_0]: { value: TAX_TYPE.EXEMPT_0, label: 'Exempt', mechanism: 'exempt', rate: 0 },
  [TAX_TYPE.RCM_5]: { value: TAX_TYPE.RCM_5, label: 'RCM - 5%', mechanism: 'rcm', rate: 5 },
  [TAX_TYPE.RCM_18]: { value: TAX_TYPE.RCM_18, label: 'RCM - 18%', mechanism: 'rcm', rate: 18 },
  [TAX_TYPE.FCM_5]: { value: TAX_TYPE.FCM_5, label: 'FCM - 5%', mechanism: 'fcm', rate: 5 },
  [TAX_TYPE.FCM_18]: { value: TAX_TYPE.FCM_18, label: 'FCM - 18%', mechanism: 'fcm', rate: 18 },
};

export const TAX_TYPES = Object.values(TAX_TYPE);
export const DEFAULT_TAX_TYPE = TAX_TYPE.EXEMPT_0;

export const getTaxTypeMeta = (taxType) =>
  TAX_TYPE_META[taxType] || TAX_TYPE_META[DEFAULT_TAX_TYPE];
