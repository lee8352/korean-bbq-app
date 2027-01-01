/**
 * POST /api/delivery-quote
 * Calculates live delivery fee & ETA across configured courier networks:
 * - Uber Direct (when UBER_DIRECT_* keys are set)
 * - DoorDash Drive (when DOORDASH_ENABLED=true AND DOORDASH_* keys are set)
 * When both are enabled, queries both in parallel and silently selects the lowest fee
 * (with automatic failover if one provider errors or is out of range).
 * Falls back to smart Simulation Mode when neither live courier is enabled.
 * Returns an HMAC-SHA256 signed quoteToken so delivery fees, provider & schedule cannot be tampered with.
 */

import {
  isUberDirectConfigured,
  getDeliveryPrepMinutes,
  sanitizeAddressInput,
  validateAddressInput,
  toUberStructuredAddressString,
  formatDisplayAddress,
  buildDeliveryScheduleWindow,
  buildSimulatedQuote,
  createUberDirectQuote,
  signQuoteToken
} from './_uber-direct.js';

import {
  isDoorDashEnabled,
  createDoorDashDriveQuote
} from './_doordash-drive.js';
import { getFeeConfig, checkDeliveryMinOrder } from './_fee-config.js';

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
  const feePlan = getFeeConfig(env);

  if (!feePlan.deliveryEnabled) {
    return jsonResponse({
      ok: false,
      deliveryDisabled: true,
      error: 'Delivery is currently unavailable for this restaurant. Please place a Pickup order.'
    }, 403);
  }

  let body;
  try {
    body = await context.request.json();
  } catch (err) {
    return jsonResponse({ ok: false, error: 'Invalid JSON request payload.' }, 400);
  }

  if (body.subtotalCents !== undefined && body.subtotalCents !== null) {
    const minErr = checkDeliveryMinOrder(feePlan, body.subtotalCents);
    if (minErr) {
      return jsonResponse({
        ok: false,
        code: 'DELIVERY_MINIMUM_NOT_MET',
        belowMinimum: true,
        error: minErr
      }, 400);
    }
  }

  const addr = sanitizeAddressInput(body);
  const validationError = validateAddressInput(addr);
  if (validationError) {
    return jsonResponse({ ok: false, error: validationError }, 400);
  }

  const prepMinutes = getDeliveryPrepMinutes(env);
  const schedWindow = buildDeliveryScheduleWindow(body.deliveryType, body.dropoffTime, prepMinutes);
  if (schedWindow.error) {
    return jsonResponse({ ok: false, error: schedWindow.error }, 400);
  }
  const deliveryLabel = String(body.deliveryLabel || '').trim().slice(0, 80);

  const structuredAddress = toUberStructuredAddressString(addr);
  const formattedAddress = formatDisplayAddress(addr);

  const uberActive = isUberDirectConfigured(env);
  const doorDashActive = isDoorDashEnabled(env);

  const quoteOpts = {
    subtotalCents: Math.max(0, Math.round(Number(body.subtotalCents) || 0)),
    tipCents: Math.max(0, Math.round(Number(body.tipCents) || 0)),
    customerPhone: String(body.customerPhone || '').trim(),
    customerName: String(body.customerName || '').trim()
  };

  let quote = null;
  const comparison = {
    mode: uberActive && doorDashActive ? 'auto_cheapest' : (uberActive ? 'uber_direct' : (doorDashActive ? 'doordash_drive' : 'simulated')),
    winner: '',
    providers: {}
  };

  if (uberActive || doorDashActive) {
    const tasks = [];
    if (uberActive) {
      tasks.push(
        createUberDirectQuote(env, addr, schedWindow)
          .then((q) => ({ key: 'uber_direct', ok: true, quote: q }))
          .catch((err) => ({ key: 'uber_direct', ok: false, error: (err && err.message) || 'Quote unavailable' }))
      );
    }
    if (doorDashActive) {
      tasks.push(
        createDoorDashDriveQuote(env, addr, schedWindow, quoteOpts)
          .then((q) => ({ key: 'doordash_drive', ok: true, quote: q }))
          .catch((err) => ({ key: 'doordash_drive', ok: false, error: (err && err.message) || 'Quote unavailable' }))
      );
    }

    const results = await Promise.all(tasks);
    const validQuotes = [];
    const errors = [];

    for (const r of results) {
      if (r.ok && r.quote) {
        validQuotes.push(r.quote);
        comparison.providers[r.key] = {
          feeCents: r.quote.feeCents,
          etaMinutes: r.quote.etaMinutes
        };
      } else {
        errors.push(`${r.key}: ${r.error}`);
        comparison.providers[r.key] = {
          error: r.error
        };
      }
    }

    if (validQuotes.length === 0) {
      return jsonResponse({
        ok: false,
        error: errors.length > 0
          ? `Unable to calculate delivery fee for this address. (${errors[0].replace(/^(uber_direct|doordash_drive):\s*/, '')})`
          : 'Unable to calculate delivery fee for this address. Please verify the address and try again.'
      }, 400);
    }

    // Automatically select lowest delivery fee (tie-breaker: faster ETA)
    validQuotes.sort((a, b) => {
      if (a.feeCents !== b.feeCents) return a.feeCents - b.feeCents;
      return (a.etaMinutes || 35) - (b.etaMinutes || 35);
    });
    quote = validQuotes[0];
    comparison.winner = quote.provider;
  } else {
    quote = buildSimulatedQuote(addr, schedWindow);
    comparison.winner = 'simulated';
    comparison.providers.simulated = {
      feeCents: quote.feeCents,
      etaMinutes: quote.etaMinutes
    };
  }

  const tokenPayload = {
    provider: quote.provider,
    quoteId: quote.quoteId,
    feeCents: quote.feeCents,
    etaMinutes: quote.etaMinutes,
    prepMinutes: schedWindow.prepMinutes,
    dropoffEta: quote.dropoffEta,
    expiresAt: quote.expiresAt,
    structuredAddress,
    formattedAddress,
    address: addr,
    deliveryType: schedWindow.deliveryType,
    targetDropoffIso: schedWindow.targetDropoffIso || '',
    pickupReadyDt: schedWindow.pickupReadyDt,
    dropoffReadyDt: schedWindow.dropoffReadyDt,
    dropoffDeadlineDt: schedWindow.dropoffDeadlineDt,
    deliveryLabel
  };

  const quoteToken = await signQuoteToken(env, tokenPayload);

  return jsonResponse({
    ok: true,
    provider: quote.provider,
    simulated: quote.provider === 'simulated',
    quoteId: quote.quoteId,
    feeCents: quote.feeCents,
    etaMinutes: quote.etaMinutes,
    prepMinutes: schedWindow.prepMinutes,
    dropoffEta: quote.dropoffEta,
    expiresAt: quote.expiresAt,
    formattedAddress,
    deliveryType: schedWindow.deliveryType,
    deliveryLabel,
    comparison,
    quoteToken
  }, 200);
}
