/**
 * POST /api/promo-validate
 * Live promo code check for the checkout sheet (uses Cloudflare `PROMO_CODES` env var).
 */

import { evaluatePromoCode } from './_promo-codes.js';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

export async function onRequestPost(context) {
  const env = context.env || {};

  let body;
  try {
    body = await context.request.json();
  } catch (err) {
    return jsonResponse({ ok: false, error: 'Invalid JSON request payload.' }, 400);
  }

  const result = evaluatePromoCode(env, body && body.code, {
    subtotalCents: body && body.subtotalCents,
    orderType: body && body.orderType
  });

  if (!result.valid) {
    return jsonResponse({ ok: false, error: result.error }, 400);
  }

  return jsonResponse({
    ok: true,
    promo: {
      code: result.code,
      label: result.label,
      type: result.type,
      percent: result.percent,
      fixedCents: result.fixedCents,
      discountCents: result.discountCents,
      minSubtotalCents: result.minSubtotalCents,
      maxDiscountCents: result.maxDiscountCents,
      orderType: result.orderType
    }
  }, 200);
}
