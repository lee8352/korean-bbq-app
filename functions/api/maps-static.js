/**
 * GET /api/maps/static?address=...&lat=...&lng=...
 * Secure server-side proxy for Google Maps Static API.
 * - Keeps GOOGLE_PLACES_API_KEY strictly server-side (never exposed to browser).
 * - Renders a clean 640x320@2x map with POIs hidden and a crisp black pin marker.
 * - Returns JSON error (403/503/400) if key is missing or Maps Static API is not enabled.
 */

const MAPS_STATIC_URL = 'https://maps.googleapis.com/maps/api/staticmap';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const apiKey = String((env && env.GOOGLE_PLACES_API_KEY) || '').trim();
  if (!apiKey) {
    return jsonResponse({
      ok: false,
      error: 'Maps Static API key is not configured.'
    }, 503);
  }

  const url = new URL(request.url);
  const address = String(url.searchParams.get('address') || '').trim().slice(0, 200);
  const latRaw = url.searchParams.get('lat');
  const lngRaw = url.searchParams.get('lng');
  const lat = latRaw !== null && latRaw !== '' ? Number(latRaw) : NaN;
  const lng = lngRaw !== null && lngRaw !== '' ? Number(lngRaw) : NaN;
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

  if (!hasCoords && !address) {
    return jsonResponse({
      ok: false,
      error: 'Provide lat/lng coordinates or an address query parameter.'
    }, 400);
  }

  const target = hasCoords ? `${lat},${lng}` : address;
  const params = new URLSearchParams({
    center: target,
    zoom: '15',
    size: '640x320',
    scale: '2',
    maptype: 'roadmap',
    style: 'feature:poi|visibility:off',
    markers: `color:black|${target}`,
    key: apiKey
  });

  let upstream;
  try {
    upstream = await fetch(`${MAPS_STATIC_URL}?${params.toString()}`);
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: 'Unable to reach Google Maps Static API.'
    }, 502);
  }

  const contentType = String(upstream.headers.get('content-type') || '').toLowerCase();
  if (!upstream.ok || !contentType.startsWith('image/')) {
    const status = upstream.status === 403 ? 403 : (upstream.status >= 400 ? upstream.status : 502);
    return jsonResponse({
      ok: false,
      status,
      error: status === 403
        ? 'Google Maps Static API is not enabled for this API key. Enable "Maps Static API" in Google Cloud Console.'
        : 'Google Maps Static API failed to return a map image.'
    }, status);
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': contentType || 'image/png',
      'Cache-Control': 'public, max-age=3600'
    }
  });
}
