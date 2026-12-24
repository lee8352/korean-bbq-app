/**
 * POST /api/address-autocomplete
 * Secure server-side proxy for Google Places API (New):
 * - action: "suggest" -> POST https://places.googleapis.com/v1/places:autocomplete
 * - action: "details" -> GET  https://places.googleapis.com/v1/places/{placeId}
 *
 * Security & Cost Optimization:
 * - Keeps GOOGLE_PLACES_API_KEY strictly server-side (never exposed to browser).
 * - Biases suggestions around the store origin defined in `_store-config.js` (STORE_ORIGIN)
 *   and restricts results to US addresses (`includedRegionCodes: ["us"]`).
 * - Supports client-provided UUIDv4 session tokens for session-based billing.
 * - Requests ONLY Place Details Essentials SKU fields (`addressComponents`, `formattedAddress`,
 *   `location`, `postalAddress`, `id`) to stay in the lowest billing tier & highest free quota.
 */

const PLACES_AUTOCOMPLETE_URL = 'https://places.googleapis.com/v1/places:autocomplete';
const PLACES_DETAILS_BASE = 'https://places.googleapis.com/v1/places';

import { STORE_ORIGIN } from './_store-config.js';
const BIAS_RADIUS_METERS = 25000.0; // ~15.5 miles covering greater Greenville delivery zone

export function isGooglePlacesConfigured(env) {
  return Boolean(String((env && env.GOOGLE_PLACES_API_KEY) || '').trim());
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function sanitizeSessionToken(raw) {
  const token = String(raw || '').trim();
  if (!token) return '';
  // Google Places API (New) sessionToken accepts URL/filename-safe ASCII up to 36 chars (UUIDv4)
  if (!/^[A-Za-z0-9_-]{8,36}$/.test(token)) return '';
  return token;
}

function pickComponent(components, typeName, preferShort = false) {
  if (!Array.isArray(components)) return '';
  const found = components.find(
    (c) => c && Array.isArray(c.types) && c.types.includes(typeName)
  );
  if (!found) return '';
  if (preferShort) {
    return String(found.shortText || found.longText || '').trim();
  }
  return String(found.longText || found.shortText || '').trim();
}

export function parseGooglePlaceDetails(placeData) {
  const components = Array.isArray(placeData && placeData.addressComponents)
    ? placeData.addressComponents
    : [];
  const postal = (placeData && placeData.postalAddress) || {};

  const streetNumber = pickComponent(components, 'street_number', true);
  const route = pickComponent(components, 'route', true);
  const subpremise = pickComponent(components, 'subpremise', true);

  const city = (
    pickComponent(components, 'locality', false) ||
    pickComponent(components, 'sublocality_level_1', false) ||
    pickComponent(components, 'postal_town', false) ||
    pickComponent(components, 'neighborhood', false) ||
    String(postal.locality || '').trim()
  ).slice(0, 60);

  const state = (
    pickComponent(components, 'administrative_area_level_1', true) ||
    String(postal.administrativeArea || '').trim()
  ).toUpperCase().slice(0, 2);

  const rawZip =
    pickComponent(components, 'postal_code', true) ||
    String(postal.postalCode || '').trim();
  const zip = rawZip.replace(/\D/g, '').slice(0, 5);

  const country = (
    pickComponent(components, 'country', true) ||
    String(postal.regionCode || '').trim()
  ).toUpperCase();

  let street = '';
  if (streetNumber && route) {
    street = `${streetNumber} ${route}`;
  } else if (Array.isArray(postal.addressLines) && postal.addressLines[0]) {
    street = String(postal.addressLines[0]).trim();
  } else if (route) {
    street = route;
  } else if (streetNumber) {
    street = streetNumber;
  }
  street = street.slice(0, 120);

  const apt = subpremise ? subpremise.slice(0, 60) : '';
  const hasStreetNumber = Boolean(streetNumber) || /^\d+[A-Za-z0-9-]*\s+\S+/.test(street);
  const hasZip = /^\d{5}$/.test(zip);

  const loc = placeData && placeData.location ? placeData.location : null;
  const lat = loc && Number.isFinite(Number(loc.latitude)) ? Number(loc.latitude) : null;
  const lng = loc && Number.isFinite(Number(loc.longitude)) ? Number(loc.longitude) : null;

  return {
    placeId: String((placeData && placeData.id) || '').trim(),
    formattedAddress: String((placeData && placeData.formattedAddress) || '').trim(),
    street,
    apt,
    city,
    state,
    zip,
    country: country || 'US',
    hasStreetNumber,
    hasZip,
    lat,
    lng
  };
}

async function handleSuggest(apiKey, body) {
  const input = String((body && body.input) || '').trim().slice(0, 160);
  if (input.length < 3) {
    return jsonResponse({ ok: true, configured: true, suggestions: [] }, 200);
  }

  const sessionToken = sanitizeSessionToken(body && body.sessionToken);
  const reqPayload = {
    input,
    languageCode: 'en',
    regionCode: 'us',
    includedRegionCodes: ['us'],
    origin: STORE_ORIGIN,
    locationBias: {
      circle: {
        center: STORE_ORIGIN,
        radius: BIAS_RADIUS_METERS
      }
    }
  };
  if (sessionToken) {
    reqPayload.sessionToken = sessionToken;
  }

  let res, data;
  try {
    res = await fetch(PLACES_AUTOCOMPLETE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': [
          'suggestions.placePrediction.placeId',
          'suggestions.placePrediction.text.text',
          'suggestions.placePrediction.structuredFormat.mainText.text',
          'suggestions.placePrediction.structuredFormat.secondaryText.text',
          'suggestions.placePrediction.distanceMeters',
          'suggestions.placePrediction.types'
        ].join(',')
      },
      body: JSON.stringify(reqPayload)
    });
    data = await res.json();
  } catch (err) {
    return jsonResponse({
      ok: false,
      configured: true,
      error: 'Address suggestions are temporarily unavailable.'
    }, 502);
  }

  if (!res.ok) {
    const statusText = (data && data.error && data.error.status) || `HTTP_${res.status}`;
    return jsonResponse({
      ok: false,
      configured: true,
      code: statusText,
      error: 'Unable to fetch address suggestions right now.'
    }, res.status >= 400 && res.status < 500 ? 400 : 502);
  }

  const rawSuggestions = Array.isArray(data && data.suggestions) ? data.suggestions : [];
  const suggestions = [];

  for (const entry of rawSuggestions) {
    const pred = entry && entry.placePrediction;
    if (!pred || !pred.placeId) continue;
    const fullText = String((pred.text && pred.text.text) || '').trim();
    const mainText = String(
      (pred.structuredFormat && pred.structuredFormat.mainText && pred.structuredFormat.mainText.text) ||
      fullText
    ).trim();
    const secondaryText = String(
      (pred.structuredFormat && pred.structuredFormat.secondaryText && pred.structuredFormat.secondaryText.text) ||
      ''
    ).trim();
    const rawDist = Number(pred.distanceMeters);
    const distanceMeters = Number.isFinite(rawDist) && rawDist > 0 ? Math.round(rawDist) : null;
    const types = Array.isArray(pred.types) ? pred.types.slice(0, 6).map((t) => String(t)) : [];

    suggestions.push({
      placeId: String(pred.placeId),
      mainText,
      secondaryText,
      fullText,
      distanceMeters,
      types
    });
    if (suggestions.length >= 5) break;
  }

  return jsonResponse({
    ok: true,
    configured: true,
    suggestions
  }, 200);
}

async function handleDetails(apiKey, body) {
  const placeId = String((body && body.placeId) || '').trim();
  if (!/^[A-Za-z0-9_-]{8,256}$/.test(placeId)) {
    return jsonResponse({ ok: false, configured: true, error: 'Invalid place ID.' }, 400);
  }

  const sessionToken = sanitizeSessionToken(body && body.sessionToken);
  const qs = new URLSearchParams({
    languageCode: 'en',
    regionCode: 'us'
  });
  if (sessionToken) {
    qs.set('sessionToken', sessionToken);
  }

  let res, data;
  try {
    res = await fetch(`${PLACES_DETAILS_BASE}/${encodeURIComponent(placeId)}?${qs.toString()}`, {
      method: 'GET',
      headers: {
        'X-Goog-Api-Key': apiKey,
        // Strictly Place Details Essentials SKU fields only (never displayName / Pro SKU)
        'X-Goog-FieldMask': 'id,formattedAddress,addressComponents,location,postalAddress'
      }
    });
    data = await res.json();
  } catch (err) {
    return jsonResponse({
      ok: false,
      configured: true,
      error: 'Unable to load address details right now.'
    }, 502);
  }

  if (!res.ok || !data) {
    const statusText = (data && data.error && data.error.status) || `HTTP_${res.status}`;
    return jsonResponse({
      ok: false,
      configured: true,
      code: statusText,
      error: 'Unable to load details for that address. You can still type it manually.'
    }, res.status >= 400 && res.status < 500 ? 400 : 502);
  }

  const address = parseGooglePlaceDetails(data);
  return jsonResponse({
    ok: true,
    configured: true,
    address
  }, 200);
}

export async function onRequestPost(context) {
  const env = context.env || {};
  const apiKey = String(env.GOOGLE_PLACES_API_KEY || '').trim();

  if (!apiKey) {
    return jsonResponse({
      ok: true,
      configured: false,
      suggestions: []
    }, 200);
  }

  let body;
  try {
    body = await context.request.json();
  } catch (err) {
    return jsonResponse({ ok: false, configured: true, error: 'Invalid JSON request payload.' }, 400);
  }

  const action = String((body && body.action) || 'suggest').trim().toLowerCase();
  if (action === 'details') {
    return handleDetails(apiKey, body);
  }
  return handleSuggest(apiKey, body);
}
