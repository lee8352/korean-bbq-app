/**
 * Standard Guest Fee Plan & per-store delivery toggle.
 *
 * Supported env vars:
 * - FEE_PLAN_MODE: "starter_guest_fee" | "legacy"
 * - DELIVERY_ENABLED: "true" | "false" (default "true")
 * - DELIVERY_MIN_ORDER_CENTS: integer cents (default 2500 = $25.00 in starter_guest_fee)
 * - DELIVERY_FEE_TYPE: "percent_capped" | "flat"
 * - DELIVERY_FEE_RATE: decimal fraction (default 0.07 = 7%)
 * - DELIVERY_FEE_CAP_CENTS: integer cents (default 499 = $4.99)
 * - PICKUP_FEE_FLAT_CENTS: integer cents (default 99 = $0.99)
 * - ABSORB_PLATFORM_CARD_FEE_RATE: decimal fraction (default 0.029 = 2.9% absorbed, not double-charged)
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

export function isDeliveryEnabled(env) {
  const raw = env && env.DELIVERY_ENABLED;
  if (raw === undefined || raw === null || String(raw).trim() === '') return true;
  return String(raw).trim().toLowerCase() !== 'false';
}

export function getFeePlan(env) {
  const e = env || {};
  const modeRaw = String(e.FEE_PLAN_MODE || 'legacy').trim().toLowerCase();
  const mode = modeRaw === 'starter_guest_fee' ? 'starter_guest_fee' : 'legacy';
  const deliveryEnabled = isDeliveryEnabled(e);

  if (mode === 'starter_guest_fee') {
    const feeTypeRaw = String(e.DELIVERY_FEE_TYPE || 'percent_capped').trim().toLowerCase();
    return {
      mode: 'starter_guest_fee',
      deliveryEnabled,
      deliveryMinOrderCents: parseNonNegInt(e.DELIVERY_MIN_ORDER_CENTS, 2500),
      deliveryFeeType: feeTypeRaw === 'flat' ? 'flat' : 'percent_capped',
      deliveryFeeRate: parseRate(e.DELIVERY_FEE_RATE, 0.07, 0.25),
      deliveryFeeCapCents: parseNonNegInt(e.DELIVERY_FEE_CAP_CENTS, 499),
      pickupFeeFlatCents: parseNonNegInt(e.PICKUP_FEE_FLAT_CENTS, 99),
      absorbPlatformCardFeeRate: parseRate(e.ABSORB_PLATFORM_CARD_FEE_RATE, 0.029, 0.15)
    };
  }

  return {
    mode: 'legacy',
    deliveryEnabled,
    deliveryMinOrderCents: 0,
    deliveryFeeType: 'legacy',
    deliveryFeeRate: 0,
    deliveryFeeCapCents: 0,
    pickupFeeFlatCents: 0,
    absorbPlatformCardFeeRate: parseRate(e.ABSORB_PLATFORM_CARD_FEE_RATE, 0, 0.15)
  };
}

export function computeStarterServiceFeeCents(plan, { orderType, subtotalCents }) {
  if (!plan || plan.mode !== 'starter_guest_fee') return 0;
  const isDelivery = String(orderType || 'PICKUP').toUpperCase() === 'DELIVERY';
  if (!isDelivery) {
    return Math.max(0, Math.round(Number(plan.pickupFeeFlatCents) || 0));
  }
  const sub = Math.max(0, Math.round(Number(subtotalCents) || 0));
  if (plan.deliveryFeeType === 'flat') {
    return Math.max(0, Math.round(Number(plan.deliveryFeeCapCents) || 0));
  }
  const rawPct = Math.round(sub * (Number(plan.deliveryFeeRate) || 0));
  const cap = Math.max(0, Math.round(Number(plan.deliveryFeeCapCents) || 0));
  return cap > 0 ? Math.min(cap, rawPct) : rawPct;
}

export function checkDeliveryMinOrder(plan, subtotalCents) {
  if (!plan || !plan.deliveryMinOrderCents) return '';
  const sub = Math.max(0, Math.round(Number(subtotalCents) || 0));
  if (sub < plan.deliveryMinOrderCents) {
    const minStr = `$${(plan.deliveryMinOrderCents / 100).toFixed(2)}`;
    const remStr = `$${((plan.deliveryMinOrderCents - sub) / 100).toFixed(2)}`;
    return `Delivery requires a minimum order of ${minStr}. Please add ${remStr} more.`;
  }
  return '';
}
