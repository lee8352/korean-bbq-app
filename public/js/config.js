/**
 * Frontend runtime config.
 * - Web / PWA (served by the Worker): API calls are same-origin ('').
 * - Native Capacitor shells (iOS/Android): the app is loaded from capacitor://localhost,
 *   so API calls must target the deployed Worker origin below (CORS is allowed in worker.js).
 */
export const APP_CONFIG = {
  productionApiBase: 'https://korean-bbq-app.lee83527.workers.dev',
  promo: {
    enabled: true,
    code: 'WELCOME3',
    headline: '$3 OFF orders $25+',
    minSubtotalCents: 2500,
    discountCents: 300
  },
  store: {
    name: 'Korean BBQ',
    shortName: 'Korean BBQ',
    locationLabel: 'Greenville, SC',
    tagline: 'Authentic Homestyle Korean Kitchen',
    ratingText: 'Google 4.8★ (380+ Reviews)',
    address: '1099 E Butler Rd #101-A, Greenville, SC 29607',
    phoneDisplay: '(864) 349-1099',
    phoneHref: 'tel:+18643491099',
    mapsHref: 'https://maps.google.com/?q=ARISU+1099+Korean+Restaurant+1099+E+Butler+Rd+Greenville+SC',
    hoursSummary: 'Mon–Thu 11:00 AM–9:00 PM · Fri–Sat 11:00 AM–10:00 PM · Sun 11:30 AM–8:00 PM',
    timezone: 'America/New_York',
    // 0 = Sun … 6 = Sat (keep in sync with functions/api/_store-config.js)
    hours: {
      0: ['11:30', '20:00'],
      1: ['11:00', '21:00'],
      2: ['11:00', '21:00'],
      3: ['11:00', '21:00'],
      4: ['11:00', '21:00'],
      5: ['11:00', '22:00'],
      6: ['11:00', '22:00']
    }
  }
};

export function isNativeApp() {
  const cap = typeof window !== 'undefined' ? window.Capacitor : null;
  return Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
}

export function apiUrl(path) {
  return (isNativeApp() ? APP_CONFIG.productionApiBase : '') + path;
}

export function assetUrl(path) {
  const s = String(path || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s) || s.startsWith('./') || s.startsWith('data:')) return s;
  return s.startsWith('/') ? `.${s}` : `./${s}`;
}
