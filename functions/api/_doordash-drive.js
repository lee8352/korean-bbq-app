/**
 * DoorDash Drive API v2 helper for Cloudflare Workers / Pages Functions.
 * Uses pure Web Crypto API (HS256 JWT with `dd-ver: DD-JWT-V1`) — zero Node.js dependencies.
 *
 * Environment variables:
 * - DOORDASH_ENABLED ("true" to activate Uber vs DoorDash auto-cheapest routing; "false" or unset keeps Uber-only)
 * - DOORDASH_DEVELOPER_ID
 * - DOORDASH_KEY_ID
 * - DOORDASH_SIGNING_SECRET (Secret — Base64URL-encoded key from DoorDash Developer Portal)
 */

import {
  STORE_PICKUP,
  normalizeUsPhone,
  formatDisplayAddress
} from './_uber-direct.js';
import { BRAND } from './_store-config.js';

const DOORDASH_API_BASE = 'https://openapi.doordash.com/drive/v2';
const QUOTE_TTL_MS = 15 * 60 * 1000;

export function isDoorDashCredentialsPresent(env) {
  const e = env || {};
  return Boolean(
    String(e.DOORDASH_DEVELOPER_ID || '').trim() &&
    String(e.DOORDASH_KEY_ID || '').trim() &&
    String(e.DOORDASH_SIGNING_SECRET || '').trim()
  );
}

export function isDoorDashEnabled(env) {
  const e = env || {};
  const flag = String(e.DOORDASH_ENABLED || '').trim().toLowerCase() === 'true';
  return flag && isDoorDashCredentialsPresent(e);
}

function toBase64Url(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const cleaned = String(str || '').trim().replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (cleaned.length % 4)) % 4;
  const padded = cleaned + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toUtcIsoNoMs(isoStr) {
  const ms = Date.parse(String(isoStr || ''));
  if (Number.isNaN(ms)) return '';
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function buildDoorDashAddressComponents(addr) {
  const comp = {
    street_address: addr.street,
    city: addr.city,
    state: addr.state,
    zip_code: addr.zip,
    country: 'US'
  };
  if (addr.apt) comp.sub_premise = addr.apt;
  return comp;
}

function getStorePickupFormattedAddress() {
  return formatDisplayAddress({
    street: STORE_PICKUP.street,
    apt: STORE_PICKUP.apt,
    city: STORE_PICKUP.city,
    state: STORE_PICKUP.state,
    zip: STORE_PICKUP.zip
  });
}

function splitCustomerName(fullName) {
  const parts = String(fullName || 'Guest').trim().split(/\s+/).filter(Boolean);
  const given = (parts[0] || 'Guest').slice(0, 60);
  const family = parts.length > 1 ? parts.slice(1).join(' ').slice(0, 60) : '';
  return { given, family };
}

function extractDoorDashError(data, fallbackMsg) {
  if (!data) return fallbackMsg;
  if (Array.isArray(data.field_errors) && data.field_errors.length > 0) {
    const first = data.field_errors[0];
    if (first && (first.error || first.message)) {
      return `${first.field ? first.field + ': ' : ''}${first.error || first.message}`;
    }
  }
  return data.message || data.reason || data.code || fallbackMsg;
}

export async function createDoorDashJwt(env) {
  const developerId = String(env.DOORDASH_DEVELOPER_ID || '').trim();
  const keyId = String(env.DOORDASH_KEY_ID || '').trim();
  const signingSecret = String(env.DOORDASH_SIGNING_SECRET || '').trim();

  if (!developerId || !keyId || !signingSecret) {
    throw new Error('DoorDash Drive credentials are incomplete.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = {
    alg: 'HS256',
    typ: 'JWT',
    'dd-ver': 'DD-JWT-V1'
  };
  const payload = {
    aud: 'doordash',
    iss: developerId,
    kid: keyId,
    exp: nowSec + 300,
    iat: nowSec
  };

  const enc = new TextEncoder();
  const headerB64 = toBase64Url(enc.encode(JSON.stringify(header)));
  const payloadB64 = toBase64Url(enc.encode(JSON.stringify(payload)));
  const signingInput = `${headerB64}.${payloadB64}`;

  const keyBytes = fromBase64Url(signingSecret);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(signingInput));
  const sigB64 = toBase64Url(signature);
  return `${signingInput}.${sigB64}`;
}

const DOORDASH_QUOTE_FALLBACK_PHONE = '+16505555555';

export function resolveQuoteDropoffPhone(rawPhone) {
  const normalized = normalizeUsPhone(rawPhone);
  if (/^\+1\d{10}$/.test(normalized) && normalized !== STORE_PICKUP.phoneE164) {
    return normalized;
  }
  return DOORDASH_QUOTE_FALLBACK_PHONE;
}

export async function createDoorDashDriveQuote(env, addr, schedWindow = {}, opts = {}) {
  const jwt = await createDoorDashJwt(env);
  const externalDeliveryId = `${BRAND.idPrefix}-q-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const dropoffAddress = formatDisplayAddress(addr);
  const quoteDropoffPhone = resolveQuoteDropoffPhone(opts.customerPhone);
  const hasRealCustomerPhone = quoteDropoffPhone !== DOORDASH_QUOTE_FALLBACK_PHONE;

  const body = {
    external_delivery_id: externalDeliveryId,
    pickup_address: getStorePickupFormattedAddress(),
    pickup_business_name: STORE_PICKUP.name,
    pickup_phone_number: STORE_PICKUP.phoneE164,
    pickup_instructions: `Ask front counter for ${BRAND.shortName} direct delivery bag.`,
    dropoff_address: dropoffAddress,
    dropoff_address_components: buildDoorDashAddressComponents(addr),
    dropoff_phone_number: quoteDropoffPhone,
    dropoff_contact_given_name: String(opts.customerName || 'Guest').trim().split(/\s+/)[0] || 'Guest',
    dropoff_contact_send_notifications: hasRealCustomerPhone,
    contactless_dropoff: true
  };

  const orderVal = Math.max(0, Math.round(Number(opts.subtotalCents) || 0));
  if (orderVal > 0) body.order_value = orderVal;

  const tipVal = Math.max(0, Math.round(Number(opts.tipCents) || 0));
  if (tipVal > 0) body.tip = tipVal;

  // For scheduled deliveries pass dropoff_time; for ASAP pass pickup_time (kitchen prep window)
  // DoorDash accepts EITHER pickup_time OR dropoff_time (UTC ISO-8601 without ms), never both.
  if (schedWindow.deliveryType === 'SCHEDULED' && schedWindow.targetDropoffIso) {
    const targetIso = toUtcIsoNoMs(schedWindow.targetDropoffIso);
    if (targetIso) body.dropoff_time = targetIso;
  } else if (schedWindow.deliveryType === 'SCHEDULED' && schedWindow.dropoffDeadlineDt) {
    const fallbackIso = toUtcIsoNoMs(schedWindow.dropoffDeadlineDt);
    if (fallbackIso) body.dropoff_time = fallbackIso;
  } else if (schedWindow.pickupReadyDt) {
    const pickupIso = toUtcIsoNoMs(schedWindow.pickupReadyDt);
    if (pickupIso) body.pickup_time = pickupIso;
  }

  const res = await fetch(`${DOORDASH_API_BASE}/quotes`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${jwt}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  let data;
  try {
    data = await res.json();
  } catch (err) {
    throw new Error('Invalid response from DoorDash Drive Quote API.');
  }

  if (!res.ok || !data || !Number.isFinite(Number(data.fee))) {
    throw new Error(extractDoorDashError(data, 'Unable to calculate DoorDash delivery quote for this address.'));
  }

  const feeCents = Math.max(0, Math.round(Number(data.fee)));
  const now = Date.now();
  const dropoffEta = data.dropoff_time_estimated || data.estimated_dropoff_time || new Date(now + 35 * 60 * 1000).toISOString();
  const parsedEtaMs = Date.parse(dropoffEta);
  const etaMinutes = !Number.isNaN(parsedEtaMs)
    ? Math.max(20, Math.min(180, Math.round((parsedEtaMs - now) / 60000)))
    : 35;

  return {
    provider: 'doordash_drive',
    quoteId: data.external_delivery_id || externalDeliveryId,
    feeCents,
    etaMinutes,
    dropoffEta,
    expiresAt: now + QUOTE_TTL_MS
  };
}

export async function createDoorDashDriveDelivery(env, params) {
  const jwt = await createDoorDashJwt(env);
  const shortRand = crypto.randomUUID().replace(/-/g, '').slice(0, 8);
  const externalDeliveryId = `${BRAND.idPrefix}-${String(params.orderShortCode || 'ORD').toLowerCase()}-${shortRand}`;
  const { given, family } = splitCustomerName(params.customerName);
  const prepMin = Number.isFinite(Number(params.prepMinutes))
    ? Math.max(5, Math.min(90, Math.round(Number(params.prepMinutes))))
    : 20;

  const items = (params.items || []).map((item, idx) => ({
    name: String(item.name || 'Menu Item').slice(0, 100),
    quantity: Math.max(1, Number(item.qty) || 1),
    external_id: `item-${idx + 1}`,
    price: Math.max(0, Math.round(Number(item.unitCents) || 0))
  }));

  const body = {
    external_delivery_id: externalDeliveryId,
    pickup_address: getStorePickupFormattedAddress(),
    pickup_business_name: STORE_PICKUP.name,
    pickup_phone_number: STORE_PICKUP.phoneE164,
    pickup_instructions: `${BRAND.shortName} Order #${params.orderShortCode} — Ask front counter for delivery bag.`,
    pickup_reference_tag: `Order #${params.orderShortCode}`,
    dropoff_address: params.formattedAddress,
    dropoff_phone_number: normalizeUsPhone(params.customerPhone),
    dropoff_contact_given_name: given,
    dropoff_contact_send_notifications: true,
    contactless_dropoff: true,
    order_value: Math.max(0, Math.round(Number(params.subtotalCents) || 0)),
    tip: Math.max(0, Math.round(Number(params.tipCents) || 0)),
    items
  };

  if (family) body.dropoff_contact_family_name = family;
  if (params.address && params.address.street) {
    body.dropoff_address_components = buildDoorDashAddressComponents(params.address);
  }
  if (params.dropoffNotes) {
    body.dropoff_instructions = String(params.dropoffNotes).slice(0, 250);
  }

  if (params.deliveryType === 'SCHEDULED') {
    const targetIso = toUtcIsoNoMs(params.targetDropoffIso || params.dropoffDeadlineDt);
    if (targetIso) body.dropoff_time = targetIso;
  } else {
    // Always pass kitchen prep time from payment moment so Dasher arrives when food is ready
    const pickupIso = toUtcIsoNoMs(new Date(Date.now() + prepMin * 60 * 1000).toISOString());
    if (pickupIso) body.pickup_time = pickupIso;
  }

  const res = await fetch(`${DOORDASH_API_BASE}/deliveries`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${jwt}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  let data;
  try {
    data = await res.json();
  } catch (err) {
    throw new Error('Invalid response from DoorDash Drive Delivery API.');
  }

  if (!res.ok || !data || !data.external_delivery_id) {
    throw new Error(extractDoorDashError(data, 'DoorDash Drive could not dispatch a driver.'));
  }

  const now = Date.now();
  const dropoffEta = data.dropoff_time_estimated || params.dropoffEta || new Date(now + 35 * 60 * 1000).toISOString();
  const parsedEtaMs = Date.parse(dropoffEta);
  const etaMinutes = !Number.isNaN(parsedEtaMs)
    ? Math.max(20, Math.min(180, Math.round((parsedEtaMs - now) / 60000)))
    : (params.etaMinutes || 35);

  return {
    provider: 'doordash_drive',
    deliveryId: data.external_delivery_id,
    supportReference: data.support_reference || '',
    status: data.delivery_status || 'created',
    trackingUrl: data.tracking_url || '',
    dropoffEta,
    etaMinutes,
    feeCents: Number.isFinite(Number(data.fee)) ? Math.round(Number(data.fee)) : params.deliveryFeeCents
  };
}
