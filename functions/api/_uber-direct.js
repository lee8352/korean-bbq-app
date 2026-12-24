/**
 * Shared Uber Direct API + Quote Signing + Simulation Fallback helpers.
 * Works natively on Cloudflare Workers and Cloudflare Pages Functions (Web Crypto API).
 *
 * Environment variables (all optional — falls back to Simulation Mode when unset):
 * - UBER_DIRECT_CUSTOMER_ID
 * - UBER_DIRECT_CLIENT_ID
 * - UBER_DIRECT_CLIENT_SECRET (Secret)
 * - UBER_DIRECT_ENV ("sandbox" | "production", optional)
 */

import { STORE_PICKUP, BRAND } from './_store-config.js';

export { STORE_PICKUP };

const UBER_OAUTH_URL = 'https://auth.uber.com/oauth/v2/token';
const UBER_API_BASE = 'https://api.uber.com/v1/customers';
const QUOTE_TTL_MS = 15 * 60 * 1000; // 15 minutes (matches Uber Direct quote expiry)
const QUOTE_EXPIRY_BUFFER_MS = 30 * 1000; // 30-second safety margin so quotes don't expire mid-checkout
export const DEFAULT_DELIVERY_PREP_MINUTES = 20;

export function getDeliveryPrepMinutes(env) {
  const raw = env && env.DELIVERY_PREP_MINUTES;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return DEFAULT_DELIVERY_PREP_MINUTES;
  }
  const parsed = Math.round(Number(raw));
  if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 90) {
    return parsed;
  }
  return DEFAULT_DELIVERY_PREP_MINUTES;
}

// Module-level OAuth token cache (Uber tokens last 30 days; rate limit is 100/hr)
let cachedToken = {
  accessToken: '',
  expiresAt: 0,
  clientId: ''
};

export function isUberDirectConfigured(env) {
  const e = env || {};
  return Boolean(
    String(e.UBER_DIRECT_CUSTOMER_ID || '').trim() &&
    String(e.UBER_DIRECT_CLIENT_ID || '').trim() &&
    String(e.UBER_DIRECT_CLIENT_SECRET || '').trim()
  );
}

export function normalizeUsPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return String(raw || '').trim();
}

export function sanitizeAddressInput(raw) {
  const street = String((raw && raw.street) || '').trim().slice(0, 120);
  const apt = String((raw && raw.apt) || '').trim().slice(0, 60);
  const city = String((raw && raw.city) || '').trim().slice(0, 60);
  const state = String((raw && raw.state) || '').trim().toUpperCase().slice(0, 2);
  const zip = String((raw && raw.zip) || '').replace(/\D/g, '').slice(0, 5);
  return { street, apt, city, state, zip };
}

export function validateAddressInput(addr) {
  if (!addr.street || addr.street.length < 3) {
    return 'Please enter a valid street address (e.g., 100 Main St).';
  }
  if (!addr.city || addr.city.length < 2) {
    return 'Please enter a city name.';
  }
  if (!/^[A-Z]{2}$/.test(addr.state)) {
    return 'Please enter a 2-letter US state code (e.g., SC).';
  }
  if (!/^\d{5}$/.test(addr.zip)) {
    return 'Please enter a valid 5-digit ZIP code (e.g., 29607).';
  }
  return '';
}

export function toUberStructuredAddressString(addr) {
  const streetArr = addr.apt ? [addr.street, addr.apt] : [addr.street];
  return JSON.stringify({
    street_address: streetArr,
    city: addr.city,
    state: addr.state,
    zip_code: addr.zip,
    country: 'US'
  });
}

export function formatDisplayAddress(addr) {
  const line1 = addr.apt ? `${addr.street}, ${addr.apt}` : addr.street;
  return `${line1}, ${addr.city}, ${addr.state} ${addr.zip}`;
}

export function getStorePickupAddressString() {
  return toUberStructuredAddressString({
    street: STORE_PICKUP.street,
    apt: STORE_PICKUP.apt,
    city: STORE_PICKUP.city,
    state: STORE_PICKUP.state,
    zip: STORE_PICKUP.zip
  });
}

// ---------------------------------------------------------------------------
// HMAC-SHA256 Signed Quote Tokens (Stateless, Tamper-Proof Delivery Fee)
// ---------------------------------------------------------------------------
function toBase64Url(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function getSigningSecret(env) {
  const e = env || {};
  const secret = String(
    e.DELIVERY_QUOTE_SECRET ||
    e.UBER_DIRECT_CLIENT_SECRET ||
    e.DOORDASH_SIGNING_SECRET ||
    e.SQUARE_ACCESS_TOKEN ||
    'arisu1099-sandbox-quote-signing-key'
  ).trim();
  return secret;
}

async function hmacSign(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return toBase64Url(sig);
}

export async function signQuoteToken(env, payload) {
  const enc = new TextEncoder();
  const payloadB64 = toBase64Url(enc.encode(JSON.stringify(payload)));
  const sig = await hmacSign(getSigningSecret(env), payloadB64);
  return `${payloadB64}.${sig}`;
}

export async function verifyQuoteToken(env, token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return { error: 'Missing or invalid delivery quote. Please recalculate your delivery fee.' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { error: 'Invalid delivery quote token.' };
  }
  const [payloadB64, providedSig] = parts;
  const expectedSig = await hmacSign(getSigningSecret(env), payloadB64);
  if (providedSig.length !== expectedSig.length) {
    return { error: 'Delivery quote verification failed. Please recalculate delivery fee.' };
  }
  // Constant-time comparison
  let diff = 0;
  for (let i = 0; i < expectedSig.length; i++) {
    diff |= providedSig.charCodeAt(i) ^ expectedSig.charCodeAt(i);
  }
  if (diff !== 0) {
    return { error: 'Delivery quote verification failed. Please recalculate delivery fee.' };
  }
  let payload;
  try {
    const dec = new TextDecoder();
    payload = JSON.parse(dec.decode(fromBase64Url(payloadB64)));
  } catch (err) {
    return { error: 'Corrupted delivery quote payload. Please recalculate delivery fee.' };
  }
  if (!payload || !payload.expiresAt || Date.now() > Number(payload.expiresAt) - QUOTE_EXPIRY_BUFFER_MS) {
    return { error: 'Your delivery quote has expired. Please refresh your delivery fee before paying.' };
  }
  if (!Number.isFinite(Number(payload.feeCents)) || Number(payload.feeCents) < 0) {
    return { error: 'Invalid delivery fee in quote.' };
  }
  return { payload };
}

// ---------------------------------------------------------------------------
// Uber Direct OAuth2 Token (Cached)
// ---------------------------------------------------------------------------
export async function getUberAccessToken(env) {
  const clientId = String(env.UBER_DIRECT_CLIENT_ID || '').trim();
  const clientSecret = String(env.UBER_DIRECT_CLIENT_SECRET || '').trim();
  const now = Date.now();

  if (cachedToken.accessToken && cachedToken.clientId === clientId && now < cachedToken.expiresAt) {
    return cachedToken.accessToken;
  }

  const scope = String(env.UBER_DIRECT_SCOPE || 'eats.deliveries').trim();
  const form = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'client_credentials',
    scope
  });

  const res = await fetch(UBER_OAUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString()
  });

  let data;
  try {
    data = await res.json();
  } catch (err) {
    throw new Error('Failed to parse Uber Direct authentication response.');
  }

  if (!res.ok || !data || !data.access_token) {
    const rawMsg = (data && (data.error_description || data.error || data.message)) || 'Uber Direct authentication failed.';
    if (String(rawMsg).toLowerCase().includes('scope') || (data && data.error === 'invalid_scope')) {
      throw new Error(
        `Uber OAuth "${rawMsg}" — Check direct.uber.com -> Developer: turn ON the blue "Test mode" toggle and copy Test Mode Customer ID / Client ID / Client Secret (Production keys require Billing & approval first; regular developer.uber.com keys lack eats.deliveries).`
      );
    }
    throw new Error(rawMsg);
  }

  const ttlSec = Math.max(300, Number(data.expires_in) || 3600);
  cachedToken = {
    accessToken: data.access_token,
    expiresAt: now + (ttlSec - 300) * 1000,
    clientId
  };
  return data.access_token;
}

export function buildDeliveryScheduleWindow(deliveryType, dropoffTimeIso, prepMinutes = DEFAULT_DELIVERY_PREP_MINUTES) {
  const safePrep = Number.isFinite(Number(prepMinutes)) && Number(prepMinutes) >= 5 && Number(prepMinutes) <= 90
    ? Math.round(Number(prepMinutes))
    : DEFAULT_DELIVERY_PREP_MINUTES;
  const isScheduled = String(deliveryType || 'ASAP').toUpperCase() === 'SCHEDULED';
  const now = Date.now();
  if (!isScheduled) {
    const pickupReadyDt = new Date(now + safePrep * 60 * 1000).toISOString();
    return {
      deliveryType: 'ASAP',
      prepMinutes: safePrep,
      targetDropoffIso: '',
      pickupReadyDt,
      dropoffReadyDt: '',
      dropoffDeadlineDt: ''
    };
  }
  const targetMs = Date.parse(String(dropoffTimeIso || ''));
  if (Number.isNaN(targetMs)) {
    return { error: 'Please select a valid scheduled delivery time.' };
  }
  if (targetMs < now + 35 * 60 * 1000) {
    return { error: 'Scheduled delivery must be at least 40 minutes from now.' };
  }
  const targetDropoffIso = new Date(targetMs).toISOString();
  const pickupReadyDt = new Date(Math.max(now + safePrep * 60 * 1000, targetMs - 30 * 60 * 1000)).toISOString();
  const dropoffReadyDt = new Date(targetMs - 10 * 60 * 1000).toISOString();
  const dropoffDeadlineDt = new Date(targetMs + 20 * 60 * 1000).toISOString();
  return {
    deliveryType: 'SCHEDULED',
    prepMinutes: safePrep,
    targetDropoffIso,
    pickupReadyDt,
    dropoffReadyDt,
    dropoffDeadlineDt
  };
}

// ---------------------------------------------------------------------------
// Create Quote (Uber Direct Live API OR Smart Simulation Fallback)
// ---------------------------------------------------------------------------
export function buildSimulatedQuote(addr, schedWindow = {}) {
  const prepMin = Number.isFinite(Number(schedWindow.prepMinutes))
    ? Math.max(5, Math.round(Number(schedWindow.prepMinutes)))
    : DEFAULT_DELIVERY_PREP_MINUTES;
  const zipNum = Number(addr.zip) || 29607;
  let feeCents = 649;
  let driveMinutes = 15;

  if (addr.zip === '29607') {
    feeCents = 549;
    driveMinutes = 10;
  } else if (zipNum >= 29601 && zipNum <= 29617) {
    const offset = Math.abs(zipNum - 29607) % 5;
    feeCents = 599 + offset * 50;
    driveMinutes = 12 + offset * 3;
  } else if (addr.state === 'SC' && zipNum >= 29600 && zipNum <= 29699) {
    feeCents = 799;
    driveMinutes = 20;
  } else {
    feeCents = 699;
    driveMinutes = 15;
  }

  const etaMinutes = prepMin + driveMinutes;
  const now = Date.now();
  const dropoffEta = schedWindow.deliveryType === 'SCHEDULED' && schedWindow.dropoffDeadlineDt
    ? schedWindow.dropoffDeadlineDt
    : new Date(now + etaMinutes * 60 * 1000).toISOString();
  const expiresAt = now + QUOTE_TTL_MS;
  const quoteId = `sim_dqt_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;

  return {
    provider: 'simulated',
    quoteId,
    feeCents,
    etaMinutes,
    dropoffEta,
    expiresAt
  };
}

export async function createUberDirectQuote(env, addr, schedWindow = {}) {
  const customerId = String(env.UBER_DIRECT_CUSTOMER_ID || '').trim();
  const token = await getUberAccessToken(env);
  const pickupAddress = getStorePickupAddressString();
  const dropoffAddress = toUberStructuredAddressString(addr);
  const prepMin = Number.isFinite(Number(schedWindow.prepMinutes))
    ? Math.max(5, Math.round(Number(schedWindow.prepMinutes)))
    : getDeliveryPrepMinutes(env);

  const quoteReqBody = {
    pickup_address: pickupAddress,
    dropoff_address: dropoffAddress,
    pickup_phone_number: STORE_PICKUP.phoneE164
  };
  if (schedWindow.pickupReadyDt) {
    quoteReqBody.pickup_ready_dt = schedWindow.pickupReadyDt;
  }
  if (schedWindow.deliveryType === 'SCHEDULED' && schedWindow.dropoffReadyDt && schedWindow.dropoffDeadlineDt) {
    quoteReqBody.dropoff_ready_dt = schedWindow.dropoffReadyDt;
    quoteReqBody.dropoff_deadline_dt = schedWindow.dropoffDeadlineDt;
  }

  const res = await fetch(`${UBER_API_BASE}/${encodeURIComponent(customerId)}/delivery_quotes`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(quoteReqBody)
  });

  let data;
  try {
    data = await res.json();
  } catch (err) {
    throw new Error('Invalid response from Uber Direct Quote API.');
  }

  if (!res.ok || !data || !data.id) {
    const detail = (data && (data.message || data.code)) || 'Unable to deliver to this address via Uber Direct.';
    throw new Error(detail);
  }

  const now = Date.now();
  const feeCents = Number(data.fee);
  const parsedDropoffMs = data.dropoff_eta ? Date.parse(data.dropoff_eta) : NaN;
  const etaFromDropoff = !Number.isNaN(parsedDropoffMs)
    ? Math.round((parsedDropoffMs - now) / 60000)
    : NaN;
  const rawDuration = Number(data.duration);
  const etaMinutes = Number.isFinite(etaFromDropoff) && etaFromDropoff >= prepMin
    ? Math.min(180, etaFromDropoff)
    : Math.max(prepMin + 8, Number.isFinite(rawDuration) && rawDuration > 0 ? Math.round(rawDuration) : (prepMin + 15));
  const dropoffEta = data.dropoff_eta || new Date(now + etaMinutes * 60 * 1000).toISOString();
  const parsedExpires = data.expires ? Date.parse(data.expires) : NaN;
  const expiresAt = !Number.isNaN(parsedExpires) ? parsedExpires : (now + QUOTE_TTL_MS);

  return {
    provider: 'uber_direct',
    quoteId: data.id,
    feeCents: Number.isFinite(feeCents) ? Math.round(feeCents) : 699,
    etaMinutes,
    dropoffEta,
    expiresAt
  };
}

// ---------------------------------------------------------------------------
// Create Delivery (Uber Direct Live API OR Simulation)
// ---------------------------------------------------------------------------
export async function createUberDirectDelivery(env, params) {
  const customerId = String(env.UBER_DIRECT_CUSTOMER_ID || '').trim();
  const token = await getUberAccessToken(env);
  const pickupAddress = getStorePickupAddressString();
  const dropoffAddress = params.dropoffStructuredAddress;
  const prepMin = Number.isFinite(Number(params.prepMinutes))
    ? Math.max(5, Math.round(Number(params.prepMinutes)))
    : getDeliveryPrepMinutes(env);

  const manifestItems = (params.items || []).map((item) => ({
    name: String(item.name || 'Menu Item').slice(0, 100),
    quantity: Math.max(1, Number(item.qty) || 1),
    size: 'medium',
    price: Math.max(0, Number(item.unitCents) || 0)
  }));

  const payload = {
    quote_id: params.quoteId,
    pickup_name: STORE_PICKUP.name,
    pickup_address: pickupAddress,
    pickup_phone_number: STORE_PICKUP.phoneE164,
    pickup_notes: `${BRAND.shortName} Order #${params.orderShortCode} — Ask front counter for delivery bag.`,
    dropoff_name: params.customerName,
    dropoff_address: dropoffAddress,
    dropoff_phone_number: normalizeUsPhone(params.customerPhone),
    dropoff_notes: params.dropoffNotes || 'Leave at door if no answer.',
    manifest_items: manifestItems,
    manifest_total_value: Math.max(0, Number(params.subtotalCents) || 0),
    external_id: params.orderId,
    tip: Math.max(0, Number(params.tipCents) || 0),
    undeliverable_action: 'leave_at_door'
  };

  if (params.deliveryType === 'SCHEDULED' && params.pickupReadyDt) {
    payload.pickup_ready_dt = params.pickupReadyDt;
    payload.dropoff_ready_dt = params.dropoffReadyDt;
    payload.dropoff_deadline_dt = params.dropoffDeadlineDt;
  } else {
    // Always pass kitchen prep window for ASAP so courier arrives when food is ready (not immediately)
    const now = Date.now();
    const quotedPickupMs = params.pickupReadyDt ? Date.parse(params.pickupReadyDt) : NaN;
    payload.pickup_ready_dt = !Number.isNaN(quotedPickupMs) && quotedPickupMs >= now + 5 * 60 * 1000
      ? new Date(quotedPickupMs).toISOString()
      : new Date(now + prepMin * 60 * 1000).toISOString();
  }

  if (String(env.UBER_DIRECT_ROBO_COURIER || '').trim().toLowerCase() === 'true') {
    payload.test_specifications = {
      robo_courier_specification: { mode: 'auto' }
    };
  }

  const res = await fetch(`${UBER_API_BASE}/${encodeURIComponent(customerId)}/deliveries`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  let data;
  try {
    data = await res.json();
  } catch (err) {
    throw new Error('Invalid response from Uber Direct Delivery API.');
  }

  if (!res.ok || !data || !data.id) {
    const detail = (data && (data.message || data.code)) || 'Uber Direct could not dispatch a courier.';
    throw new Error(detail);
  }

  const now = Date.now();
  const finalDropoffEta = data.dropoff_eta || params.dropoffEta || '';
  const parsedFinalMs = finalDropoffEta ? Date.parse(finalDropoffEta) : NaN;
  const finalEtaMinutes = !Number.isNaN(parsedFinalMs) && parsedFinalMs > now
    ? Math.max(prepMin + 5, Math.min(180, Math.round((parsedFinalMs - now) / 60000)))
    : (params.etaMinutes || (prepMin + 15));

  return {
    provider: 'uber_direct',
    deliveryId: data.id,
    status: data.status || 'pending',
    trackingUrl: data.tracking_url || '',
    dropoffEta: finalDropoffEta,
    etaMinutes: finalEtaMinutes,
    feeCents: Number.isFinite(Number(data.fee)) ? Number(data.fee) : params.deliveryFeeCents
  };
}
