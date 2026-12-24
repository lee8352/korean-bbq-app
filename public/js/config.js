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
    ratingText: 'Google 4.6★ (1.1k+ Reviews)',
    ratingShort: '4.6 (1.1k+)',
    address: '1170 Woodruff Rd, Greenville, SC 29607',
    addressShort: '1170 Woodruff Rd, Greenville',
    phoneDisplay: '(864) 286-0505',
    phoneHref: 'tel:+18642860505',
    mapsHref: 'https://maps.google.com/?q=Korean+BBQ+1170+Woodruff+Rd+Greenville+SC+29607',
    hoursSummary: 'Tue–Fri 11:00 AM–2:30 PM, 5:00–9:00 PM · Sat 11:00 AM–9:00 PM · Sun 11:00 AM–8:30 PM · Mon Closed',
    timezone: 'America/New_York',
    // 0 = Sun … 6 = Sat (supports multiple intervals per day; keep in sync with functions/api/_store-config.js)
    hours: {
      0: [['11:00', '20:30']],
      1: [],
      2: [['11:00', '14:30'], ['17:00', '21:00']],
      3: [['11:00', '14:30'], ['17:00', '21:00']],
      4: [['11:00', '14:30'], ['17:00', '21:00']],
      5: [['11:00', '14:30'], ['17:00', '21:00']],
      6: [['11:00', '21:00']]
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
