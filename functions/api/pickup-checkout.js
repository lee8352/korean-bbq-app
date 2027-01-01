/**
 * POST /api/pickup-checkout
 * Step A: Verify items & prices against authoritative server catalog, then create Square Order (PICKUP).
 * Step B: Charge tokenized card via Square Payments API using exact order.total_money.amount + separate tip_money.
 *
 * Security:
 * - Uses SQUARE_ACCESS_TOKEN strictly from Cloudflare Pages `context.env`.
 * - Authoritative server-side price lookup prevents client-side price tampering.
 * - Every cart line is re-priced from the shared catalog (`public/data/menu.js`) via `_menu-catalog.js`;
 *   items flagged `online: false` (catering, alcohol, etc.) are rejected.
 */

import {
  verifyQuoteToken,
  createUberDirectDelivery,
  isUberDirectConfigured,
  getDeliveryPrepMinutes,
  STORE_PICKUP
} from './_uber-direct.js';
import {
  createDoorDashDriveDelivery,
  isDoorDashEnabled
} from './_doordash-drive.js';
import { evaluatePromoCode } from './_promo-codes.js';
import {
  sanitizeEmail,
  syncSquareCustomer
} from './_square-customers.js';
import {
  getFeeConfig,
  getTaxConfig,
  computeOrderPricing,
  checkDeliveryMinOrder
} from './_fee-config.js';
import { resolveCatalogItem } from './_menu-catalog.js';
import { BRAND } from './_store-config.js';

const SQUARE_API_VERSION = '2025-01-23';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function formatSquareError(sqData, fallbackMsg) {
  const errs = Array.isArray(sqData && sqData.errors) ? sqData.errors : [];
  if (errs.length === 0) return fallbackMsg;
  const first = errs[0] || {};
  const code = String(first.code || '');
  const friendlyMap = {
    CARD_DECLINED: 'Your card was declined. Please check your card details or try another card.',
    CARD_DECLINED_VERIFICATION_REQUIRED: 'Card verification failed. Please verify your card details and try again.',
    CVV_FAILURE: 'The security code (CVV) did not match. Please double-check and try again.',
    INVALID_EXPIRATION: 'The card expiration date is invalid or expired.',
    INSUFFICIENT_FUNDS: 'Insufficient funds on this card. Please try another payment method.',
    ADDRESS_VERIFICATION_FAILURE: 'Billing ZIP / postal code did not match your card.',
    VERIFY_AVS_FAILURE: 'Billing ZIP / postal code did not match your card.',
    GENERIC_DECLINE: 'Payment was declined by your card issuer. Please try another card.',
    BAD_EXPIRATION: 'Please check your card expiration date.',
    INVALID_CARD: 'Invalid card number. Please check and try again.',
    INVALID_CARD_DATA: 'Invalid card details. Please check and try again.',
    UNAUTHORIZED: 'Square API authentication failed. Please verify SQUARE_ACCESS_TOKEN and SQUARE_ENV.'
  };
  if (friendlyMap[code]) return friendlyMap[code];
  return first.detail || first.category || fallbackMsg;
}

function normalizeUsPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return String(raw || '').trim();
}

export async function handleUnifiedCheckout(context, forcedOrderType = '') {
  const env = context.env || {};
  const accessToken = String(env.SQUARE_ACCESS_TOKEN || '').trim();
  const locationId = String(env.SQUARE_LOCATION_ID || '').trim();
  const squareEnv = String(env.SQUARE_ENV || 'sandbox').trim().toLowerCase() === 'production'
    ? 'production'
    : 'sandbox';
  const baseUrl = squareEnv === 'production'
    ? 'https://connect.squareup.com'
    : 'https://connect.squareupsandbox.com';

  if (!accessToken || !locationId) {
    return jsonResponse({
      ok: false,
      error: 'Square Online Checkout is not configured yet. Please set SQUARE_ACCESS_TOKEN and SQUARE_LOCATION_ID in Cloudflare Environment Variables.'
    }, 500);
  }

  let body;
  try {
    body = await context.request.json();
  } catch (err) {
    return jsonResponse({ ok: false, error: 'Invalid JSON request payload.' }, 400);
  }

  const requestedType = forcedOrderType || String(body.orderType || 'PICKUP').trim().toUpperCase();
  const orderType = requestedType === 'DELIVERY' ? 'DELIVERY' : 'PICKUP';
  const isDelivery = orderType === 'DELIVERY';

  const feeConfig = getFeeConfig(env);
  const taxConfig = getTaxConfig(env);
  if (isDelivery && !feeConfig.deliveryEnabled) {
    return jsonResponse({
      ok: false,
      deliveryDisabled: true,
      error: `Delivery is currently unavailable at ${BRAND.name}. Please switch to Pickup.`
    }, 403);
  }

  const pausePickup = String(env.PAUSE_PICKUP || '').trim().toLowerCase() === 'true';
  const pauseDelivery = String(env.PAUSE_DELIVERY || '').trim().toLowerCase() === 'true';
  const pauseMessage = String(env.PAUSE_MESSAGE || '').trim();
  if ((isDelivery && pauseDelivery) || (!isDelivery && pausePickup)) {
    return jsonResponse({
      ok: false,
      paused: true,
      error: pauseMessage || `Online ${isDelivery ? 'delivery' : 'pickup'} orders are temporarily paused. Please call ${STORE_PICKUP.phoneDisplay}.`
    }, 503);
  }

  const sourceId = String(body.sourceId || '').trim();
  const customerName = String(body.customerName || '').trim().slice(0, 100);
  const customerPhoneRaw = String(body.customerPhone || '').trim();
  const customerPhone = normalizeUsPhone(customerPhoneRaw);
  const customerEmailRaw = String(body.customerEmail || '').trim();
  const customerEmail = sanitizeEmail(customerEmailRaw);
  const marketingOptIn = Boolean(body.marketingOptIn);
  const rawPromoCode = String(body.promoCode || '').trim();
  const pickupType = String(body.pickupType || 'ASAP').toUpperCase() === 'SCHEDULED' ? 'SCHEDULED' : 'ASAP';
  const pickupTime = String(body.pickupTime || '').trim();
  const pickupLabel = String(body.pickupLabel || '').trim().slice(0, 80);
  const note = String(body.note || '').trim().slice(0, 400);
  const dropoffNotes = String(body.dropoffNotes || note || '').trim().slice(0, 300);
  const rawItems = Array.isArray(body.items) ? body.items : [];
  const tipCents = Math.max(0, Math.min(50000, Math.round(Number(body.tipCents) || 0)));

  if (!sourceId) {
    return jsonResponse({ ok: false, error: 'Missing payment token. Please re-enter your card and try again.' }, 400);
  }
  if (!customerName) {
    return jsonResponse({ ok: false, error: `Please enter your name for ${isDelivery ? 'delivery' : 'pickup'}.` }, 400);
  }
  if (customerPhoneRaw.replace(/\D/g, '').length < 10) {
    return jsonResponse({ ok: false, error: 'Please enter a valid 10-digit phone number.' }, 400);
  }
  if (customerEmailRaw && !customerEmail) {
    return jsonResponse({ ok: false, error: 'Please enter a valid email address or leave it blank.' }, 400);
  }
  if (rawItems.length === 0) {
    return jsonResponse({ ok: false, error: 'Your cart is empty.' }, 400);
  }
  if (!isDelivery && pickupType === 'SCHEDULED') {
    const parsedTime = Date.parse(pickupTime);
    if (!pickupTime || Number.isNaN(parsedTime)) {
      return jsonResponse({ ok: false, error: 'Please choose a valid scheduled pickup time.' }, 400);
    }
  }

  // Verify signed delivery quote token if DELIVERY order
  let verifiedQuote = null;
  let deliveryFeeCents = 0;
  if (isDelivery) {
    const quoteCheck = await verifyQuoteToken(env, body.quoteToken);
    if (quoteCheck.error) {
      return jsonResponse({ ok: false, error: quoteCheck.error }, 400);
    }
    verifiedQuote = quoteCheck.payload;
    deliveryFeeCents = Math.max(0, Math.round(Number(verifiedQuote.feeCents) || 0));
  }

  // Build server-verified Square line_items with SC split-tax LINE_ITEM references
  const stateTaxUid = `${BRAND.idPrefix}-sc-state-tax`;
  const hospTaxUid = `${BRAND.idPrefix}-local-hospitality-tax`;
  const lineItems = [];
  const summaryItems = [];
  let subtotalCents = 0;

  for (const rawItem of rawItems) {
    const qty = Math.floor(Number(rawItem && rawItem.qty));
    if (!Number.isFinite(qty) || qty < 1 || qty > 50) {
      return jsonResponse({ ok: false, error: 'Invalid item quantity in cart.' }, 400);
    }
    const resolved = resolveCatalogItem(rawItem);
    if (resolved.error) {
      return jsonResponse({ ok: false, error: resolved.error }, 400);
    }
    const { entry, displayName } = resolved;
    subtotalCents += entry.cents * qty;
    lineItems.push({
      name: displayName,
      quantity: String(qty),
      base_price_money: {
        amount: entry.cents,
        currency: 'USD'
      },
      applied_taxes: [
        { tax_uid: stateTaxUid },
        { tax_uid: hospTaxUid }
      ]
    });
    summaryItems.push({
      name: displayName,
      qty,
      unitCents: entry.cents,
      lineCents: entry.cents * qty
    });
  }

  // Authoritative server-side promo code validation (if provided)
  let appliedPromo = null;
  if (rawPromoCode) {
    const promoEval = evaluatePromoCode(env, rawPromoCode, { subtotalCents, orderType });
    if (!promoEval.valid) {
      return jsonResponse({ ok: false, error: promoEval.error }, 400);
    }
    appliedPromo = promoEval;
  }

  const promoDiscountCents = appliedPromo ? Math.max(0, Math.round(Number(appliedPromo.discountCents) || 0)) : 0;
  const pricing = computeOrderPricing({
    subtotalCents,
    promoDiscountCents,
    deliveryFeeCents,
    tipCents,
    orderType,
    feeConfig,
    taxConfig
  });

  // Enforce delivery minimum order AFTER promo discount
  if (isDelivery) {
    const minErr = checkDeliveryMinOrder(feeConfig, pricing.discountedFoodCents);
    if (minErr) {
      return jsonResponse({
        ok: false,
        code: 'DELIVERY_MINIMUM_NOT_MET',
        belowMinimum: true,
        error: minErr
      }, 400);
    }
  }

  const stateTaxPercentStr = String(Number((taxConfig.stateSalesTaxRate * 100).toFixed(3)));
  const hospTaxPercentStr = String(Number((taxConfig.localHospitalityTaxRate * 100).toFixed(3)));

  // Guard against ultra-large promos reducing the card/wallet charge below Square's $1.00 minimum
  if (pricing.orderTotalBeforeTipCents < 100) {
    return jsonResponse({
      ok: false,
      error: 'Online card & wallet payments require a minimum order total of $1.00. Please add an item or remove the promo code.'
    }, 400);
  }

  const prepMinutes = (isDelivery && verifiedQuote && Number.isFinite(Number(verifiedQuote.prepMinutes)))
    ? Math.max(5, Math.min(90, Math.round(Number(verifiedQuote.prepMinutes))))
    : getDeliveryPrepMinutes(env);

  const sqHeaders = {
    'Authorization': `Bearer ${accessToken}`,
    'Square-Version': SQUARE_API_VERSION,
    'Content-Type': 'application/json'
  };

  // Non-blocking Square Customer Directory auto-sync (free on all Square plans)
  const customerSync = await syncSquareCustomer({
    baseUrl,
    sqHeaders,
    customerName,
    customerPhoneE164: customerPhone,
    customerEmail,
    address: isDelivery && verifiedQuote ? verifiedQuote.address : null,
    marketingOptIn
  });
  const squareCustomerId = customerSync.customerId || '';

  // NOTE on Square Orders API:
  // Square hides raw third-party `type: "DELIVERY"` fulfillments from POS / Order Manager unless enrolled in closed Delivery Beta.
  // Using `type: "PICKUP"` with a clear `[DELIVERY]` recipient prefix + drop-off address in `note` ensures EVERY delivery order
  // immediately chimes on Square POS / KDS so the kitchen prepares the bag for the Uber Direct courier pickup!
  const isScheduledDelivery = isDelivery && verifiedQuote.deliveryType === 'SCHEDULED' && verifiedQuote.pickupReadyDt;
  const pickupDetails = {
    recipient: {
      display_name: isDelivery ? `[DELIVERY] ${customerName}` : customerName,
      phone_number: customerPhone
    },
    schedule_type: isDelivery ? (isScheduledDelivery ? 'SCHEDULED' : 'ASAP') : pickupType
  };
  if (isDelivery) {
    if (isScheduledDelivery) {
      pickupDetails.pickup_at = verifiedQuote.pickupReadyDt;
    } else {
      pickupDetails.prep_time_duration = `PT${prepMinutes}M`;
    }
  } else if (pickupType === 'ASAP') {
    pickupDetails.prep_time_duration = `PT${prepMinutes}M`;
  } else {
    pickupDetails.pickup_at = pickupTime;
  }

  if (isDelivery) {
    const providerTag = verifiedQuote.provider === 'doordash_drive'
      ? 'DOORDASH DRIVE'
      : (verifiedQuote.provider === 'uber_direct' ? 'UBER DIRECT' : 'DIRECT DELIVERY SIM');
    const schedTag = isScheduledDelivery && verifiedQuote.deliveryLabel ? `Scheduled: ${verifiedQuote.deliveryLabel}` : '';
    const noteParts = [
      `[${providerTag}] Deliver to: ${verifiedQuote.formattedAddress}`,
      schedTag,
      dropoffNotes ? `Drop-off: ${dropoffNotes}` : '',
      note && note !== dropoffNotes ? `Kitchen: ${note}` : ''
    ].filter(Boolean);
    pickupDetails.note = noteParts.join(' | ').slice(0, 500);
  } else if (note) {
    pickupDetails.note = note;
  }

  // -------------------------------------------------------------------------
  // STEP A: Create Square Order (POST /v2/orders)
  // -------------------------------------------------------------------------
  const sqOrderObj = {
    location_id: locationId,
    source: { name: isDelivery ? BRAND.deliverySourceLabel : BRAND.pickupSourceLabel },
    line_items: lineItems,
    taxes: [
      {
        uid: stateTaxUid,
        name: `SC State Sales Tax (${stateTaxPercentStr}%)`,
        percentage: stateTaxPercentStr,
        scope: 'LINE_ITEM'
      },
      {
        uid: hospTaxUid,
        name: `Local Hospitality Tax (${hospTaxPercentStr}%)`,
        percentage: hospTaxPercentStr,
        scope: 'LINE_ITEM'
      }
    ],
    fulfillments: [
      {
        type: 'PICKUP',
        state: 'PROPOSED',
        pickup_details: pickupDetails
      }
    ]
  };

  if (squareCustomerId) {
    sqOrderObj.customer_id = squareCustomerId;
  }

  if (appliedPromo && appliedPromo.squareDiscount) {
    sqOrderObj.discounts = [appliedPromo.squareDiscount];
  }

  const serviceCharges = [];
  if (isDelivery && pricing.deliveryFeeCents > 0) {
    const delCharge = {
      uid: `${BRAND.idPrefix}-delivery-fee`,
      name: 'Delivery Fee',
      amount_money: {
        amount: pricing.deliveryFeeCents,
        currency: 'USD'
      },
      calculation_phase: 'SUBTOTAL_PHASE',
      taxable: Boolean(taxConfig.taxDeliveryFee)
    };
    if (taxConfig.taxDeliveryFee) {
      delCharge.applied_taxes = [{ tax_uid: stateTaxUid }];
    }
    serviceCharges.push(delCharge);
  }
  if (pricing.guestServiceFeeCents > 0) {
    const svcCharge = {
      uid: `${BRAND.idPrefix}-online-service-fee`,
      name: 'Online Service Fee',
      amount_money: {
        amount: pricing.guestServiceFeeCents,
        currency: 'USD'
      },
      calculation_phase: 'SUBTOTAL_PHASE',
      taxable: Boolean(taxConfig.taxOnlineServiceFee)
    };
    if (taxConfig.taxOnlineServiceFee) {
      svcCharge.applied_taxes = [{ tax_uid: stateTaxUid }];
    }
    serviceCharges.push(svcCharge);
  }
  if (serviceCharges.length > 0) {
    sqOrderObj.service_charges = serviceCharges;
  }

  const orderPayload = {
    idempotency_key: crypto.randomUUID(),
    order: sqOrderObj
  };

  let orderRes, orderData;
  try {
    orderRes = await fetch(`${baseUrl}/v2/orders`, {
      method: 'POST',
      headers: sqHeaders,
      body: JSON.stringify(orderPayload)
    });
    orderData = await orderRes.json();
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: 'Unable to reach Square Orders API. Please try again in a moment.'
    }, 502);
  }

  if (!orderRes.ok || !orderData || !orderData.order || !orderData.order.id) {
    return jsonResponse({
      ok: false,
      error: formatSquareError(orderData, `Failed to create ${isDelivery ? 'delivery' : 'pickup'} order with Square.`)
    }, orderRes.status >= 400 && orderRes.status < 500 ? 400 : 500);
  }

  const createdOrder = orderData.order;
  const orderId = createdOrder.id;
  const orderShortCode = orderId.slice(-6).toUpperCase();
  const discountCents = (createdOrder.total_discount_money && Number.isFinite(Number(createdOrder.total_discount_money.amount)))
    ? Number(createdOrder.total_discount_money.amount)
    : pricing.promoDiscountCents;
  const discountedFoodCents = Math.max(0, subtotalCents - discountCents);
  const taxCents = (createdOrder.total_tax_money && Number.isFinite(Number(createdOrder.total_tax_money.amount)))
    ? Number(createdOrder.total_tax_money.amount)
    : pricing.taxCents;
  const orderTotalCents = (createdOrder.total_money && Number.isFinite(Number(createdOrder.total_money.amount)))
    ? Number(createdOrder.total_money.amount)
    : pricing.orderTotalBeforeTipCents;

  // Read exact per-tax amounts from Square response when available, fallback to server calculation
  let scStateTaxCents = pricing.scStateTaxCents;
  let localHospitalityTaxCents = pricing.localHospitalityTaxCents;
  if (Array.isArray(createdOrder.taxes)) {
    const sqState = createdOrder.taxes.find((tx) => tx && tx.uid === stateTaxUid);
    const sqHosp = createdOrder.taxes.find((tx) => tx && tx.uid === hospTaxUid);
    if (sqState && sqState.applied_money && Number.isFinite(Number(sqState.applied_money.amount))) {
      scStateTaxCents = Number(sqState.applied_money.amount);
    }
    if (sqHosp && sqHosp.applied_money && Number.isFinite(Number(sqHosp.applied_money.amount))) {
      localHospitalityTaxCents = Number(sqHosp.applied_money.amount);
    }
  }

  if (orderTotalCents < 100) {
    return jsonResponse({
      ok: false,
      error: 'Online card & wallet payments require a minimum order total of $1.00. Please add an item or remove the promo code.'
    }, 400);
  }

  // -------------------------------------------------------------------------
  // STEP B: Charge Card via Square Payments API (POST /v2/payments)
  // -------------------------------------------------------------------------
  const paymentNote = isDelivery
    ? `Delivery for ${customerName} (${customerPhoneRaw}) -> ${verifiedQuote.formattedAddress}${isScheduledDelivery && verifiedQuote.deliveryLabel ? ' [' + verifiedQuote.deliveryLabel + ']' : ''}${appliedPromo ? ' [Promo: ' + appliedPromo.code + ']' : ''}${dropoffNotes ? ' — ' + dropoffNotes : ''}`
    : `Pickup for ${customerName} (${customerPhoneRaw})${appliedPromo ? ' [Promo: ' + appliedPromo.code + ']' : ''}${note ? ' — ' + note : ''}`;

  const paymentPayload = {
    idempotency_key: crypto.randomUUID(),
    source_id: sourceId,
    order_id: orderId,
    location_id: locationId,
    autocomplete: true,
    amount_money: {
      amount: orderTotalCents,
      currency: 'USD'
    },
    note: paymentNote.slice(0, 500)
  };

  if (feeConfig.squareUseAppFee && pricing.platformAppFeeCents > 0 && pricing.platformAppFeeCents < orderTotalCents) {
    paymentPayload.app_fee_money = {
      amount: pricing.platformAppFeeCents,
      currency: 'USD'
    };
  }

  if (squareCustomerId) {
    paymentPayload.customer_id = squareCustomerId;
  }
  if (customerEmail) {
    paymentPayload.buyer_email_address = customerEmail;
  }

  if (tipCents > 0) {
    paymentPayload.tip_money = {
      amount: tipCents,
      currency: 'USD'
    };
  }

  let payRes, payData;
  try {
    payRes = await fetch(`${baseUrl}/v2/payments`, {
      method: 'POST',
      headers: sqHeaders,
      body: JSON.stringify(paymentPayload)
    });
    payData = await payRes.json();
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: 'Unable to reach Square Payments API. Your card was not charged.'
    }, 502);
  }

  if (!payRes.ok || !payData || !payData.payment || !payData.payment.id) {
    return jsonResponse({
      ok: false,
      error: formatSquareError(payData, 'Payment could not be completed. Please try another card.')
    }, payRes.status >= 400 && payRes.status < 500 ? 400 : 500);
  }

  const payment = payData.payment;
  const totalPaidCents = Number(payment.total_money && payment.total_money.amount) || (orderTotalCents + tipCents);

  // -------------------------------------------------------------------------
  // STEP C (DELIVERY ONLY): Dispatch Winning Courier (Uber Direct OR DoorDash Drive)
  // -------------------------------------------------------------------------
  let deliveryInfo = null;
  if (isDelivery) {
    if (verifiedQuote.provider === 'doordash_drive' && isDoorDashEnabled(env)) {
      try {
        deliveryInfo = await createDoorDashDriveDelivery(env, {
          quoteId: verifiedQuote.quoteId,
          orderId,
          orderShortCode,
          customerName,
          customerPhone,
          formattedAddress: verifiedQuote.formattedAddress,
          address: verifiedQuote.address,
          dropoffNotes,
          items: summaryItems,
          subtotalCents,
          tipCents,
          deliveryFeeCents,
          prepMinutes,
          etaMinutes: verifiedQuote.etaMinutes,
          dropoffEta: verifiedQuote.dropoffEta,
          deliveryType: verifiedQuote.deliveryType,
          targetDropoffIso: verifiedQuote.targetDropoffIso,
          dropoffDeadlineDt: verifiedQuote.dropoffDeadlineDt
        });
        deliveryInfo.formattedAddress = verifiedQuote.formattedAddress;
        deliveryInfo.dropoffNotes = dropoffNotes;
        deliveryInfo.deliveryType = verifiedQuote.deliveryType || 'ASAP';
        deliveryInfo.deliveryLabel = verifiedQuote.deliveryLabel || '';
        deliveryInfo.prepMinutes = prepMinutes;
      } catch (err) {
        deliveryInfo = {
          provider: 'doordash_drive',
          dispatchWarning: true,
          dispatchError: (err && err.message) || 'Automatic driver dispatch encountered a temporary issue.',
          status: 'manual_dispatch_needed',
          trackingUrl: '',
          etaMinutes: verifiedQuote.etaMinutes || (prepMinutes + 15),
          prepMinutes,
          dropoffEta: verifiedQuote.dropoffEta || '',
          formattedAddress: verifiedQuote.formattedAddress,
          dropoffNotes,
          deliveryType: verifiedQuote.deliveryType || 'ASAP',
          deliveryLabel: verifiedQuote.deliveryLabel || '',
          storePhone: STORE_PICKUP.phoneDisplay
        };
      }
    } else if (verifiedQuote.provider === 'uber_direct' && isUberDirectConfigured(env)) {
      try {
        deliveryInfo = await createUberDirectDelivery(env, {
          quoteId: verifiedQuote.quoteId,
          orderId,
          orderShortCode,
          customerName,
          customerPhone,
          dropoffStructuredAddress: verifiedQuote.structuredAddress,
          dropoffNotes,
          items: summaryItems,
          subtotalCents,
          tipCents,
          deliveryFeeCents,
          prepMinutes,
          etaMinutes: verifiedQuote.etaMinutes,
          dropoffEta: verifiedQuote.dropoffEta,
          deliveryType: verifiedQuote.deliveryType,
          pickupReadyDt: verifiedQuote.pickupReadyDt,
          dropoffReadyDt: verifiedQuote.dropoffReadyDt,
          dropoffDeadlineDt: verifiedQuote.dropoffDeadlineDt
        });
        deliveryInfo.formattedAddress = verifiedQuote.formattedAddress;
        deliveryInfo.dropoffNotes = dropoffNotes;
        deliveryInfo.deliveryType = verifiedQuote.deliveryType || 'ASAP';
        deliveryInfo.deliveryLabel = verifiedQuote.deliveryLabel || '';
        deliveryInfo.prepMinutes = prepMinutes;
      } catch (err) {
        deliveryInfo = {
          provider: 'uber_direct',
          dispatchWarning: true,
          dispatchError: (err && err.message) || 'Automatic driver dispatch encountered a temporary issue.',
          status: 'manual_dispatch_needed',
          trackingUrl: '',
          etaMinutes: verifiedQuote.etaMinutes || (prepMinutes + 15),
          prepMinutes,
          dropoffEta: verifiedQuote.dropoffEta || '',
          formattedAddress: verifiedQuote.formattedAddress,
          dropoffNotes,
          deliveryType: verifiedQuote.deliveryType || 'ASAP',
          deliveryLabel: verifiedQuote.deliveryLabel || '',
          storePhone: STORE_PICKUP.phoneDisplay
        };
      }
    } else {
      deliveryInfo = {
        provider: 'simulated',
        simulated: true,
        deliveryId: `sim_del_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        status: 'courier_assigned',
        trackingUrl: '',
        etaMinutes: verifiedQuote.etaMinutes || (prepMinutes + 15),
        prepMinutes,
        dropoffEta: verifiedQuote.dropoffEta || new Date(Date.now() + (prepMinutes + 15) * 60 * 1000).toISOString(),
        formattedAddress: verifiedQuote.formattedAddress,
        dropoffNotes,
        deliveryType: verifiedQuote.deliveryType || 'ASAP',
        deliveryLabel: verifiedQuote.deliveryLabel || '',
        courierName: 'Demo Driver (Simulation Mode)'
      };
    }
  }

  const finalDelivEta = deliveryInfo && Number.isFinite(Number(deliveryInfo.etaMinutes))
    ? Math.round(Number(deliveryInfo.etaMinutes))
    : (prepMinutes + 15);

  return jsonResponse({
    ok: true,
    env: squareEnv,
    orderType,
    orderId,
    orderShortCode,
    paymentId: payment.id,
    customerId: squareCustomerId,
    customerSynced: Boolean(squareCustomerId),
    subtotalCents,
    discountCents,
    promoDiscountCents: discountCents,
    discountedFoodCents,
    promoCode: appliedPromo ? appliedPromo.code : '',
    promoLabel: appliedPromo ? appliedPromo.label : '',
    deliveryFeeCents: pricing.deliveryFeeCents,
    guestServiceFeeCents: pricing.guestServiceFeeCents,
    serviceFeeCents: pricing.guestServiceFeeCents,
    stateTaxableBaseCents: pricing.stateTaxableBaseCents,
    scStateTaxCents,
    localHospitalityTaxCents,
    taxCents,
    tipCents,
    totalCents: totalPaidCents,
    platformAppFeeCents: pricing.platformAppFeeCents,
    absorbedCardFeeCents: pricing.absorbedCardFeeCents,
    feePlanMode: feeConfig.mode,
    deliveryServiceFeeCents: 0,
    receiptUrl: payment.receipt_url || '',
    pickupSummary: {
      customerName,
      customerPhone: customerPhoneRaw,
      customerEmail,
      pickupType: isDelivery ? (isScheduledDelivery ? 'SCHEDULED' : 'DELIVERY') : pickupType,
      pickupWhen: isDelivery
        ? (isScheduledDelivery && verifiedQuote.deliveryLabel
          ? verifiedQuote.deliveryLabel
          : `Est. ~${finalDelivEta}–${finalDelivEta + 10} min (incl. ~${prepMinutes}m prep)`)
        : (pickupType === 'ASAP' ? `ASAP (~${prepMinutes} min)` : (pickupLabel || pickupTime)),
      note: isDelivery ? dropoffNotes : note,
      items: summaryItems
    },
    delivery: deliveryInfo
  }, 200);
}

export async function onRequestPost(context) {
  return handleUnifiedCheckout(context);
}
