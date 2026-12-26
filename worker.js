import { onRequestGet as handleSquareConfig } from './functions/api/square-config.js';
import { onRequestPost as handlePickupCheckout } from './functions/api/pickup-checkout.js';
import { onRequestPost as handleDeliveryQuote } from './functions/api/delivery-quote.js';
import { onRequestPost as handleDeliveryCheckout } from './functions/api/delivery-checkout.js';
import { onRequestPost as handleAddressAutocomplete } from './functions/api/address-autocomplete.js';
import { onRequestPost as handlePromoValidate } from './functions/api/promo-validate.js';
import { onRequestGet as handleMapsStatic } from './functions/api/maps-static.js';
import { APPLE_PAY_DOMAIN_ASSOCIATION } from './functions/api/_apple-pay-domain.js';

/**
 * Korean BBQ — Cloudflare Worker entry
 * - /api/*  : Square checkout, delivery quote (Uber Direct / DoorDash Drive), Places autocomplete, Maps Static proxy, promo codes
 * - static  : PWA shell from ./public (ASSETS binding)
 * - CORS    : allows the Capacitor native shells (capacitor://localhost, https://localhost)
 *             plus any extra origins listed in env.ALLOWED_ORIGINS (comma-separated).
 */

async function handlePlaceDetailsAlias(context) {
  let body = {};
  try {
    body = await context.request.json();
  } catch (err) {}
  const nextReq = new Request(context.request.url, {
    method: 'POST',
    headers: context.request.headers,
    body: JSON.stringify({ ...body, action: 'details' })
  });
  return handleAddressAutocomplete({ ...context, request: nextReq });
}

const API_ROUTES = {
  '/api/square-config': { GET: handleSquareConfig },
  '/api/address-autocomplete': { POST: handleAddressAutocomplete },
  '/api/places/details': { POST: handlePlaceDetailsAlias },
  '/api/maps/static': { GET: handleMapsStatic },
  '/api/promo-validate': { POST: handlePromoValidate },
  '/api/delivery-quote': { POST: handleDeliveryQuote },
  '/api/pickup-checkout': { POST: handlePickupCheckout },
  '/api/delivery-checkout': { POST: handleDeliveryCheckout },
  '/api/delivery/create': { POST: handleDeliveryCheckout }
};

const NATIVE_APP_ORIGINS = ['capacitor://localhost', 'https://localhost', 'http://localhost', 'ionic://localhost'];

function allowedOrigin(request, env) {
  const origin = request.headers.get('Origin') || '';
  if (!origin) return '';
  const extra = String((env && env.ALLOWED_ORIGINS) || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return NATIVE_APP_ORIGINS.includes(origin) || extra.includes(origin) ? origin : '';
}

function withCors(response, origin) {
  if (!origin) return response;
  const h = new Headers(response.headers);
  h.set('Access-Control-Allow-Origin', origin);
  h.set('Vary', 'Origin');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: h });
}

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

async function serveApplePayAssociation(request, env) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return json({ ok: false, error: 'Method Not Allowed' }, 405);
  }
  let body = '';
  if (env && env.ASSETS) {
    try {
      const assetRes = await env.ASSETS.fetch(request);
      const ct = String(assetRes.headers.get('content-type') || '').toLowerCase();
      if (assetRes.ok && !ct.includes('text/html')) body = await assetRes.text();
    } catch (err) {}
  }
  if (!body) body = APPLE_PAY_DOMAIN_ASSOCIATION;
  if (!body) return new Response('Not Found', { status: 404 });
  return new Response(request.method === 'HEAD' ? null : body, {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const context = { request, env, ctx };

    if (url.pathname === '/.well-known/apple-developer-merchantid-domain-association') {
      return serveApplePayAssociation(request, env);
    }

    if (url.pathname.startsWith('/api/')) {
      const origin = allowedOrigin(request, env);
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: origin
            ? {
                'Access-Control-Allow-Origin': origin,
                'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
                'Access-Control-Allow-Headers': 'Content-Type',
                'Access-Control-Max-Age': '86400',
                Vary: 'Origin'
              }
            : {}
        });
      }
      const route = API_ROUTES[url.pathname];
      if (!route) return withCors(json({ ok: false, error: 'Not Found' }, 404), origin);
      const handler = route[request.method];
      if (!handler) return withCors(json({ ok: false, error: 'Method Not Allowed' }, 405), origin);
      return withCors(await handler(context), origin);
    }

    if (env && env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request);
      if (!assetRes.ok) return assetRes;
      const h = new Headers(assetRes.headers);
      if (
        url.pathname === '/' ||
        url.pathname === '/index.html' ||
        url.pathname === '/sw.js' ||
        url.pathname === '/manifest.webmanifest'
      ) {
        // App shell & service worker must always revalidate so installed PWAs pick up deploys immediately
        h.set('Cache-Control', 'no-cache');
      } else if (url.searchParams.has('v')) {
        // Versioned assets (?v=N) are immutable for 1 year → instant repeat opens
        h.set('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        return assetRes;
      }
      return new Response(request.method === 'HEAD' ? null : assetRes.body, { status: assetRes.status, headers: h });
    }

    return new Response('Not Found', { status: 404 });
  }
};
