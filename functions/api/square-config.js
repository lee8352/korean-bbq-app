/**
 * GET /api/square-config
 * Returns ONLY public Square Web Payments SDK, tax, fee & delivery configuration
 * (NEVER returns SQUARE_ACCESS_TOKEN, UBER_DIRECT_CLIENT_SECRET, or DOORDASH_SIGNING_SECRET).
 */

import { isUberDirectConfigured, getDeliveryPrepMinutes } from './_uber-direct.js';
import { isDoorDashEnabled, isDoorDashCredentialsPresent } from './_doordash-drive.js';
import { isGooglePlacesConfigured } from './address-autocomplete.js';
import { hasConfiguredPromoCodes } from './_promo-codes.js';
import { getFeeConfig, getTaxConfig } from './_fee-config.js';

export async function onRequestGet(context) {
  const env = context.env || {};
  const squareEnv = String(env.SQUARE_ENV || 'sandbox').trim().toLowerCase() === 'production'
    ? 'production'
    : 'sandbox';
  const appId = String(env.SQUARE_APP_ID || '').trim();
  const locationId = String(env.SQUARE_LOCATION_ID || '').trim();
  const hasAccessToken = Boolean(String(env.SQUARE_ACCESS_TOKEN || '').trim());
  const uberDirectConfigured = isUberDirectConfigured(env);
  const doorDashCredentialsPresent = isDoorDashCredentialsPresent(env);
  const doorDashEnabled = isDoorDashEnabled(env);
  const feeConfig = getFeeConfig(env);
  const taxConfig = getTaxConfig(env);
  const deliveryEnabled = feeConfig.deliveryEnabled;
  const deliveryConfigured = deliveryEnabled && (uberDirectConfigured || doorDashEnabled);
  const placesAutocompleteEnabled = isGooglePlacesConfigured(env);
  const deliveryPrepMinutes = getDeliveryPrepMinutes(env);
  const promoEnabled = hasConfiguredPromoCodes(env);

  let deliveryProvider = 'simulated';
  if (!deliveryEnabled) {
    deliveryProvider = 'disabled';
  } else if (uberDirectConfigured && doorDashEnabled) {
    deliveryProvider = 'auto_cheapest';
  } else if (uberDirectConfigured) {
    deliveryProvider = 'uber_direct';
  } else if (doorDashEnabled) {
    deliveryProvider = 'doordash_drive';
  }

  const pausePickup = String(env.PAUSE_PICKUP || '').trim().toLowerCase() === 'true';
  const pauseDelivery = String(env.PAUSE_DELIVERY || '').trim().toLowerCase() === 'true';
  const pauseMessage = String(env.PAUSE_MESSAGE || '').trim().slice(0, 200);

  const payload = {
    ok: true,
    configured: Boolean(appId && locationId && hasAccessToken),
    appId,
    locationId,
    env: squareEnv,
    taxRate: taxConfig.combinedDisplayRate,
    taxConfig,
    feeConfig,
    feePlan: feeConfig,
    deliveryPrepMinutes,
    promoEnabled,
    deliveryEnabled,
    deliveryConfigured,
    uberDirectConfigured,
    doorDashConfigured: doorDashCredentialsPresent,
    doorDashEnabled,
    deliveryProvider,
    placesAutocompleteEnabled,
    pausePickup,
    pauseDelivery,
    pauseMessage
  };

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}
