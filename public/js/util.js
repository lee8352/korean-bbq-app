export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (cents) => `$${(Math.round(Number(cents) || 0) / 100).toFixed(2)}`;

export const DEFAULT_TAX_CONFIG = {
  stateSalesTaxRate: 0.06,
  localHospitalityTaxRate: 0.02,
  combinedDisplayRate: 0.08,
  taxDeliveryFee: true,
  taxOnlineServiceFee: true
};

export const DEFAULT_FEE_CONFIG = {
  mode: 'starter_guest_fee',
  deliveryEnabled: true,
  deliveryMinOrderCents: 2500,
  deliveryFeeType: 'flat',
  deliveryFeeFlatCents: 299,
  deliveryFeeRate: 0.07,
  deliveryFeeCapCents: 699,
  pickupFeeFlatCents: 99,
  absorbPlatformCardFeeRate: 0,
  squareUseAppFee: false
};

export function normalizeTaxConfig(cfg) {
  const c = cfg || {};
  const stateSalesTaxRate = Number.isFinite(Number(c.stateSalesTaxRate))
    ? Math.max(0, Math.min(0.25, Number(c.stateSalesTaxRate)))
    : DEFAULT_TAX_CONFIG.stateSalesTaxRate;
  const localHospitalityTaxRate = Number.isFinite(Number(c.localHospitalityTaxRate))
    ? Math.max(0, Math.min(0.15, Number(c.localHospitalityTaxRate)))
    : DEFAULT_TAX_CONFIG.localHospitalityTaxRate;
  return {
    stateSalesTaxRate,
    localHospitalityTaxRate,
    combinedDisplayRate: Number((stateSalesTaxRate + localHospitalityTaxRate).toFixed(6)),
    taxDeliveryFee: typeof c.taxDeliveryFee === 'boolean' ? c.taxDeliveryFee : DEFAULT_TAX_CONFIG.taxDeliveryFee,
    taxOnlineServiceFee: typeof c.taxOnlineServiceFee === 'boolean' ? c.taxOnlineServiceFee : DEFAULT_TAX_CONFIG.taxOnlineServiceFee
  };
}

export function normalizeFeeConfig(cfg) {
  const c = cfg || {};
  const mode = String(c.mode || DEFAULT_FEE_CONFIG.mode).toLowerCase() === 'full_care_waived'
    ? 'full_care_waived'
    : 'starter_guest_fee';
  const deliveryFeeType = String(c.deliveryFeeType || DEFAULT_FEE_CONFIG.deliveryFeeType).toLowerCase() === 'percent_capped'
    ? 'percent_capped'
    : 'flat';
  const nonNegInt = (v, fb) => {
    if (v === undefined || v === null || v === '') return fb;
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= 0 ? n : fb;
  };
  return {
    mode,
    deliveryEnabled: typeof c.deliveryEnabled === 'boolean' ? c.deliveryEnabled : DEFAULT_FEE_CONFIG.deliveryEnabled,
    deliveryMinOrderCents: nonNegInt(c.deliveryMinOrderCents, DEFAULT_FEE_CONFIG.deliveryMinOrderCents),
    deliveryFeeType,
    deliveryFeeFlatCents: nonNegInt(c.deliveryFeeFlatCents, DEFAULT_FEE_CONFIG.deliveryFeeFlatCents),
    deliveryFeeRate: Number.isFinite(Number(c.deliveryFeeRate)) ? Math.max(0, Math.min(0.25, Number(c.deliveryFeeRate))) : DEFAULT_FEE_CONFIG.deliveryFeeRate,
    deliveryFeeCapCents: nonNegInt(c.deliveryFeeCapCents, DEFAULT_FEE_CONFIG.deliveryFeeCapCents),
    pickupFeeFlatCents: nonNegInt(c.pickupFeeFlatCents, DEFAULT_FEE_CONFIG.pickupFeeFlatCents),
    absorbPlatformCardFeeRate: Number.isFinite(Number(c.absorbPlatformCardFeeRate))
      ? Math.max(0, Math.min(0.5, Number(c.absorbPlatformCardFeeRate)))
      : DEFAULT_FEE_CONFIG.absorbPlatformCardFeeRate,
    squareUseAppFee: Boolean(c.squareUseAppFee)
  };
}

export function computeGuestServiceFeeCents(feeConfig, { orderType, discountedFoodCents }) {
  const fc = normalizeFeeConfig(feeConfig);
  const netFood = Math.max(0, Math.round(Number(discountedFoodCents) || 0));
  if (fc.mode === 'full_care_waived' || netFood <= 0) return 0;

  const isDelivery = String(orderType || 'PICKUP').toUpperCase() === 'DELIVERY';
  if (!isDelivery) return fc.pickupFeeFlatCents;
  if (fc.deliveryFeeType === 'percent_capped') {
    const rawPct = Math.round(netFood * fc.deliveryFeeRate);
    return fc.deliveryFeeCapCents > 0 ? Math.min(fc.deliveryFeeCapCents, rawPct) : rawPct;
  }
  return fc.deliveryFeeFlatCents;
}

export function computeOrderPricing({
  subtotalCents = 0,
  promoDiscountCents = 0,
  deliveryFeeCents = 0,
  tipCents = 0,
  orderType = 'PICKUP',
  feeConfig,
  taxConfig
}) {
  const fc = normalizeFeeConfig(feeConfig);
  const tc = normalizeTaxConfig(taxConfig);
  const isDelivery = String(orderType || 'PICKUP').toUpperCase() === 'DELIVERY';

  const sub = Math.max(0, Math.round(Number(subtotalCents) || 0));
  const promo = Math.max(0, Math.min(sub, Math.round(Number(promoDiscountCents) || 0)));
  const discountedFoodCents = Math.max(0, sub - promo);
  const delFee = isDelivery ? Math.max(0, Math.round(Number(deliveryFeeCents) || 0)) : 0;
  const tip = Math.max(0, Math.round(Number(tipCents) || 0));

  const guestServiceFeeCents = computeGuestServiceFeeCents(fc, {
    orderType: isDelivery ? 'DELIVERY' : 'PICKUP',
    discountedFoodCents
  });

  const platformAppFeeCents = Math.round(guestServiceFeeCents * (1 - fc.absorbPlatformCardFeeRate));
  const absorbedCardFeeCents = Math.max(0, guestServiceFeeCents - platformAppFeeCents);

  const stateTaxableBaseCents =
    discountedFoodCents +
    (isDelivery && tc.taxDeliveryFee ? delFee : 0) +
    (tc.taxOnlineServiceFee ? guestServiceFeeCents : 0);

  const scStateTaxCents = Math.round(stateTaxableBaseCents * tc.stateSalesTaxRate);
  const localHospitalityTaxCents = Math.round(discountedFoodCents * tc.localHospitalityTaxRate);
  const taxCents = scStateTaxCents + localHospitalityTaxCents;

  const orderTotalBeforeTipCents = discountedFoodCents + taxCents + delFee + guestServiceFeeCents;
  const totalCents = orderTotalBeforeTipCents + tip;

  return {
    subtotalCents: sub,
    promoDiscountCents: promo,
    discountedFoodCents,
    deliveryFeeCents: delFee,
    guestServiceFeeCents,
    platformAppFeeCents,
    absorbedCardFeeCents,
    stateTaxableBaseCents,
    scStateTaxCents,
    localHospitalityTaxCents,
    taxCents,
    tipCents: tip,
    orderTotalBeforeTipCents,
    totalCents
  };
}

export function formatOnlineServiceFeeLabel(feeConfig, isDelivery) {
  const fc = normalizeFeeConfig(feeConfig);
  if (!isDelivery) {
    return `Online Service Fee (${money(fc.pickupFeeFlatCents)} flat)`;
  }
  if (fc.deliveryFeeType === 'percent_capped') {
    return `Online Service Fee (max ${money(fc.deliveryFeeCapCents)})`;
  }
  return `Online Service Fee (${money(fc.deliveryFeeFlatCents)} flat)`;
}
