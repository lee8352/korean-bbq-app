/**
 * Centralized Pricing & South Carolina Split-Tax Engine (server-side single source of truth).
 * Keep identical integer-cent math in public/js/util.js.
 *
 * Korean BBQ preset defaults:
 * - FEE_PLAN_MODE = "starter_guest_fee" ("starter_guest_fee" | "full_care_waived")
 * - DELIVERY_ENABLED = "true"
 * - DELIVERY_MIN_ORDER_CENTS = "2500" ($25.00 after promo discount)
 * - DELIVERY_FEE_TYPE = "percent_capped" ("flat" | "percent_capped")
 * - DELIVERY_FEE_FLAT_CENTS = "299" (used when DELIVERY_FEE_TYPE="flat")
 * - DELIVERY_FEE_RATE = "0.07" (used when DELIVERY_FEE_TYPE="percent_capped")
 * - DELIVERY_FEE_CAP_CENTS = "699" ($6.99 cap when DELIVERY_FEE_TYPE="percent_capped")
 * - PICKUP_FEE_FLAT_CENTS = "99" ($0.99 flat pickup online service fee)
 * - ABSORB_PLATFORM_CARD_FEE_RATE = "0" (Standard Option 1: platform receives 100%)
 * - SQUARE_USE_APP_FEE = "false"
 * - STATE_SALES_TAX_RATE = "0.06" (6% SCDOR State Sales Tax)
 * - LOCAL_HOSPITALITY_TAX_RATE = "0.02" (2% County/City Local Hospitality Tax — prepared food ONLY)
 * - TAX_DELIVERY_FEE = "true"
 * - TAX_ONLINE_SERVICE_FEE = "true"
 */

function parseNonNegInt(raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function parseRate(raw, fallback, max = 0.3) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : fallback;
}

function parseBool(raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const s = String(raw).trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === 'no') return false;
  return fallback;
}

export function isDeliveryEnabled(env) {
  return parseBool(env && env.DELIVERY_ENABLED, true);
}

export function getTaxConfig(env) {
  const e = env || {};
  const stateSalesTaxRate = parseRate(e.STATE_SALES_TAX_RATE, 0.06, 0.25);
  const localHospitalityTaxRate = parseRate(e.LOCAL_HOSPITALITY_TAX_RATE, 0.02, 0.15);
  const taxDeliveryFee = parseBool(e.TAX_DELIVERY_FEE, true);
  const taxOnlineServiceFee = parseBool(e.TAX_ONLINE_SERVICE_FEE, true);
  return {
    stateSalesTaxRate,
    localHospitalityTaxRate,
    combinedDisplayRate: Number((stateSalesTaxRate + localHospitalityTaxRate).toFixed(6)),
    taxDeliveryFee,
    taxOnlineServiceFee
  };
}

export function getFeeConfig(env) {
  const e = env || {};
  const modeRaw = String(e.FEE_PLAN_MODE || 'starter_guest_fee').trim().toLowerCase();
  const mode = modeRaw === 'full_care_waived' ? 'full_care_waived' : 'starter_guest_fee';
  const feeTypeRaw = String(e.DELIVERY_FEE_TYPE || 'percent_capped').trim().toLowerCase();
  const deliveryFeeType = feeTypeRaw === 'flat' ? 'flat' : 'percent_capped';

  return {
    mode,
    deliveryEnabled: isDeliveryEnabled(e),
    deliveryMinOrderCents: parseNonNegInt(e.DELIVERY_MIN_ORDER_CENTS, 2500),
    deliveryFeeType,
    deliveryFeeFlatCents: parseNonNegInt(e.DELIVERY_FEE_FLAT_CENTS, 299),
    deliveryFeeRate: parseRate(e.DELIVERY_FEE_RATE, 0.07, 0.25),
    deliveryFeeCapCents: parseNonNegInt(e.DELIVERY_FEE_CAP_CENTS, 699),
    pickupFeeFlatCents: parseNonNegInt(e.PICKUP_FEE_FLAT_CENTS, 99),
    absorbPlatformCardFeeRate: parseRate(e.ABSORB_PLATFORM_CARD_FEE_RATE, 0, 0.5),
    squareUseAppFee: parseBool(e.SQUARE_USE_APP_FEE, false)
  };
}

export function computeGuestServiceFeeCents(feeConfig, { orderType, discountedFoodCents }) {
  const fc = feeConfig || getFeeConfig({});
  const netFood = Math.max(0, Math.round(Number(discountedFoodCents) || 0));
  if (fc.mode === 'full_care_waived' || netFood <= 0) return 0;

  const isDelivery = String(orderType || 'PICKUP').toUpperCase() === 'DELIVERY';
  if (!isDelivery) {
    return Math.max(0, Math.round(Number(fc.pickupFeeFlatCents) || 0));
  }
  if (fc.deliveryFeeType === 'percent_capped') {
    const rawPct = Math.round(netFood * (Number(fc.deliveryFeeRate) || 0));
    const cap = Math.max(0, Math.round(Number(fc.deliveryFeeCapCents) || 0));
    return cap > 0 ? Math.min(cap, rawPct) : rawPct;
  }
  return Math.max(0, Math.round(Number(fc.deliveryFeeFlatCents) || 0));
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
  const fc = feeConfig || getFeeConfig({});
  const tc = taxConfig || getTaxConfig({});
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

  const absorbRate = Math.max(0, Math.min(0.5, Number(fc.absorbPlatformCardFeeRate) || 0));
  const platformAppFeeCents = Math.round(guestServiceFeeCents * (1 - absorbRate));
  const absorbedCardFeeCents = Math.max(0, guestServiceFeeCents - platformAppFeeCents);

  const stateTaxableBaseCents =
    discountedFoodCents +
    (isDelivery && tc.taxDeliveryFee ? delFee : 0) +
    (tc.taxOnlineServiceFee ? guestServiceFeeCents : 0);

  const scStateTaxCents = Math.round(stateTaxableBaseCents * (Number(tc.stateSalesTaxRate) || 0));
  const localHospitalityTaxCents = Math.round(discountedFoodCents * (Number(tc.localHospitalityTaxRate) || 0));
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

export function checkDeliveryMinOrder(feeConfig, discountedFoodCents) {
  const minCents = feeConfig ? Math.max(0, Math.round(Number(feeConfig.deliveryMinOrderCents) || 0)) : 0;
  if (!minCents) return '';
  const netFood = Math.max(0, Math.round(Number(discountedFoodCents) || 0));
  if (netFood < minCents) {
    const minStr = `$${(minCents / 100).toFixed(2)}`;
    const remStr = `$${((minCents - netFood) / 100).toFixed(2)}`;
    return `Delivery requires a minimum order of ${minStr}. Please add ${remStr} more.`;
  }
  return '';
}

export function formatOnlineServiceFeeLabel(feeConfig, isDelivery) {
  const fc = feeConfig || getFeeConfig({});
  if (!isDelivery) {
    const flat = (Math.max(0, Math.round(Number(fc.pickupFeeFlatCents) || 0)) / 100).toFixed(2);
    return `Online Service Fee ($${flat} flat)`;
  }
  if (fc.deliveryFeeType === 'percent_capped') {
    const cap = (Math.max(0, Math.round(Number(fc.deliveryFeeCapCents) || 0)) / 100).toFixed(2);
    return `Online Service Fee (max $${cap})`;
  }
  const flat = (Math.max(0, Math.round(Number(fc.deliveryFeeFlatCents) || 0)) / 100).toFixed(2);
  return `Online Service Fee ($${flat} flat)`;
}
