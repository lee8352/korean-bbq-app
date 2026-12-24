/**
 * Free self-hosted Promo Code engine backed by Cloudflare Environment Variable `PROMO_CODES`
 * and applied natively via Square Orders API `discounts` (zero monthly Square Loyalty fee).
 *
 * Example Cloudflare env var `PROMO_CODES` (JSON object or array):
 * {
 *   "WELCOME10": { "type": "percent", "value": 10, "minSubtotalDollars": 25, "maxDiscountDollars": 20, "label": "Launch 10% Off" },
 *   "ARISU5":    { "type": "fixed", "amountDollars": 5, "minSubtotalDollars": 30, "label": "$5 Off Direct Order" },
 *   "DELIV5":    { "type": "fixed", "amountDollars": 5, "orderType": "DELIVERY", "expiresAt": "2026-12-31", "label": "$5 Off Delivery" }
 * }
 */

export const DEFAULT_DELIVERY_SERVICE_FEE_RATE = 0.029; // 2.9% pass-through on Delivery Fee + Driver Tip

export function getDeliveryServiceFeeRate(env) {
  const raw = env && env.DELIVERY_SERVICE_FEE_RATE;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return DEFAULT_DELIVERY_SERVICE_FEE_RATE;
  }
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 0.15) {
    return parsed;
  }
  return DEFAULT_DELIVERY_SERVICE_FEE_RATE;
}

export function computeDeliveryServiceFeeCents(isDelivery, deliveryFeeCents, tipCents, rate = DEFAULT_DELIVERY_SERVICE_FEE_RATE) {
  if (!isDelivery) return 0;
  const base = Math.max(0, Math.round(Number(deliveryFeeCents) || 0)) + Math.max(0, Math.round(Number(tipCents) || 0));
  const safeRate = Number.isFinite(Number(rate)) && Number(rate) > 0 ? Number(rate) : 0;
  if (base <= 0 || safeRate <= 0) return 0;
  return Math.round(base * safeRate);
}

function normalizePromoEntry(codeKey, raw) {
  if (!raw || typeof raw !== 'object') return null;
  const code = String(raw.code || codeKey || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
  if (!code) return null;
  if (raw.active === false) return null;

  let type = String(raw.type || '').trim().toLowerCase();
  let percent = 0;
  let fixedCents = 0;

  if (type === 'percent' || type === 'percentage' || (!type && raw.percent !== undefined)) {
    type = 'percent';
    const p = Number(raw.percent !== undefined ? raw.percent : raw.value);
    if (!Number.isFinite(p) || p <= 0 || p > 100) return null;
    percent = Number(p.toFixed(2));
  } else if (
    type === 'fixed' ||
    type === 'amount' ||
    type === 'dollar' ||
    raw.amountCents !== undefined ||
    raw.amountDollars !== undefined
  ) {
    type = 'fixed';
    if (raw.amountCents !== undefined && Number.isFinite(Number(raw.amountCents))) {
      fixedCents = Math.round(Number(raw.amountCents));
    } else if (raw.amountDollars !== undefined && Number.isFinite(Number(raw.amountDollars))) {
      fixedCents = Math.round(Number(raw.amountDollars) * 100);
    } else if (Number.isFinite(Number(raw.value))) {
      fixedCents = Math.round(Number(raw.value));
    }
    if (fixedCents <= 0) return null;
  } else {
    return null;
  }

  let minSubtotalCents = 0;
  if (raw.minSubtotalCents !== undefined && Number.isFinite(Number(raw.minSubtotalCents))) {
    minSubtotalCents = Math.max(0, Math.round(Number(raw.minSubtotalCents)));
  } else if (raw.minSubtotalDollars !== undefined && Number.isFinite(Number(raw.minSubtotalDollars))) {
    minSubtotalCents = Math.max(0, Math.round(Number(raw.minSubtotalDollars) * 100));
  } else if (raw.minSubtotal !== undefined && Number.isFinite(Number(raw.minSubtotal))) {
    minSubtotalCents = Math.max(0, Math.round(Number(raw.minSubtotal) * 100));
  }

  let maxDiscountCents = 0;
  if (raw.maxDiscountCents !== undefined && Number.isFinite(Number(raw.maxDiscountCents))) {
    maxDiscountCents = Math.max(0, Math.round(Number(raw.maxDiscountCents)));
  } else if (raw.maxDiscountDollars !== undefined && Number.isFinite(Number(raw.maxDiscountDollars))) {
    maxDiscountCents = Math.max(0, Math.round(Number(raw.maxDiscountDollars) * 100));
  } else if (raw.maxDiscount !== undefined && Number.isFinite(Number(raw.maxDiscount))) {
    maxDiscountCents = Math.max(0, Math.round(Number(raw.maxDiscount) * 100));
  }

  const rawOrderType = String(raw.orderType || 'ALL').trim().toUpperCase();
  const orderType = rawOrderType === 'PICKUP' || rawOrderType === 'DELIVERY' ? rawOrderType : 'ALL';
  const expiresAt = String(raw.expiresAt || '').trim();
  const defaultLabel = type === 'percent'
    ? `${percent}% Off`
    : `$${(fixedCents / 100).toFixed(2)} Off`;
  const label = String(raw.label || defaultLabel).trim().slice(0, 60);

  return {
    code,
    type,
    percent,
    fixedCents,
    minSubtotalCents,
    maxDiscountCents,
    orderType,
    expiresAt,
    label
  };
}

export function parsePromoCatalog(env) {
  const rawStr = String((env && env.PROMO_CODES) || '').trim();
  if (!rawStr) return {};

  let parsed;
  try {
    parsed = JSON.parse(rawStr);
  } catch (err) {
    return {};
  }

  const catalog = {};
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      const entry = normalizePromoEntry('', item);
      if (entry) catalog[entry.code] = entry;
    }
  } else if (parsed && typeof parsed === 'object') {
    for (const [k, v] of Object.entries(parsed)) {
      const entry = normalizePromoEntry(k, v);
      if (entry) catalog[entry.code] = entry;
    }
  }
  return catalog;
}

export function hasConfiguredPromoCodes(env) {
  return Object.keys(parsePromoCatalog(env)).length > 0;
}

function isPromoExpired(expiresAt) {
  if (!expiresAt) return false;
  // Support YYYY-MM-DD (valid through end of that calendar day US/Eastern -> +05:00 next day UTC)
  if (/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)) {
    const endMs = Date.parse(`${expiresAt}T23:59:59-05:00`);
    return Number.isFinite(endMs) && Date.now() > endMs;
  }
  const ms = Date.parse(expiresAt);
  return Number.isFinite(ms) && Date.now() > ms;
}

function fmtUsd(cents) {
  return `$${(Math.max(0, Number(cents) || 0) / 100).toFixed(2)}`;
}

export function evaluatePromoCode(env, rawCode, opts = {}) {
  const code = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
  if (!code) {
    return { valid: false, error: 'Please enter a promo code.' };
  }

  const catalog = parsePromoCatalog(env);
  const entry = catalog[code];
  if (!entry) {
    return { valid: false, error: `Promo code "${code}" is invalid or no longer active.` };
  }

  if (isPromoExpired(entry.expiresAt)) {
    return { valid: false, error: `Promo code "${code}" has expired.` };
  }

  const orderType = String(opts.orderType || 'PICKUP').trim().toUpperCase() === 'DELIVERY' ? 'DELIVERY' : 'PICKUP';
  if (entry.orderType !== 'ALL' && entry.orderType !== orderType) {
    return {
      valid: false,
      error: `Promo code "${code}" is only valid for ${entry.orderType === 'DELIVERY' ? 'Delivery' : 'Pickup'} orders.`
    };
  }

  const subtotalCents = Math.max(0, Math.round(Number(opts.subtotalCents) || 0));
  if (subtotalCents <= 0) {
    return { valid: false, error: 'Add items to your cart before applying a promo code.' };
  }

  if (entry.minSubtotalCents > 0 && subtotalCents < entry.minSubtotalCents) {
    return {
      valid: false,
      error: `Promo code "${code}" requires a minimum food subtotal of ${fmtUsd(entry.minSubtotalCents)}.`
    };
  }

  let discountCents = 0;
  let usedPercentageMode = false;

  if (entry.type === 'percent') {
    const rawPctDiscount = Math.round(subtotalCents * (entry.percent / 100));
    if (entry.maxDiscountCents > 0 && rawPctDiscount > entry.maxDiscountCents) {
      discountCents = entry.maxDiscountCents;
      usedPercentageMode = false;
    } else {
      discountCents = rawPctDiscount;
      usedPercentageMode = true;
    }
  } else {
    discountCents = entry.fixedCents;
  }

  // Never discount more than food subtotal
  if (discountCents > subtotalCents) {
    discountCents = subtotalCents;
    usedPercentageMode = false;
  }

  if (discountCents <= 0) {
    return { valid: false, error: `Promo code "${code}" does not apply to this order.` };
  }

  const squareDiscount = usedPercentageMode
    ? {
        uid: 'arisu-promo-discount',
        name: `Promo ${entry.code} (${entry.label})`.slice(0, 255),
        percentage: String(entry.percent),
        scope: 'ORDER'
      }
    : {
        uid: 'arisu-promo-discount',
        name: `Promo ${entry.code} (${entry.label})`.slice(0, 255),
        amount_money: {
          amount: discountCents,
          currency: 'USD'
        },
        scope: 'ORDER'
      };

  return {
    valid: true,
    code: entry.code,
    label: entry.label,
    type: entry.type,
    percent: entry.percent,
    fixedCents: entry.fixedCents,
    discountCents,
    minSubtotalCents: entry.minSubtotalCents,
    maxDiscountCents: entry.maxDiscountCents,
    orderType: entry.orderType,
    squareDiscount
  };
}
