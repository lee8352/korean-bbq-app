/**
 * Single source of truth for store identity used by every backend module
 * (Square order source labels, Uber Direct / DoorDash Drive pickup details,
 * Google Places location bias, quote-id prefixes).
 *
 * To white-label this codebase for another restaurant, edit ONLY this file
 * (plus `public/data/menu.js` and `public/js/config.js`).
 */

export const BRAND = {
  name: 'Korean BBQ',
  shortName: 'Korean BBQ',
  // Used for Square order `source.name` (shows in Square POS / Order Manager)
  pickupSourceLabel: 'Korean BBQ App / Web Order',
  deliverySourceLabel: 'Korean BBQ Direct Delivery',
  // Lowercase slug used for Square uids and courier external delivery ids
  idPrefix: 'kbbq'
};

// Courier pickup address (Uber Direct + DoorDash Drive) — replace with actual store address in new project
export const STORE_PICKUP = {
  name: 'Korean BBQ',
  street: '1099 E Butler Rd',
  apt: '#101-A',
  city: 'Greenville',
  state: 'SC',
  zip: '29607',
  country: 'US',
  phoneE164: '+18643491099',
  phoneDisplay: '(864) 349-1099'
};

// 1099 E Butler Rd #101-A, Greenville, SC 29607 — Google Places geocode
export const STORE_ORIGIN = {
  latitude: 34.8117266,
  longitude: -82.278437
};

// Display hours (local America/New_York). Verify with the owner before launch.
export const STORE_HOURS = {
  timezone: 'America/New_York',
  // 0 = Sunday … 6 = Saturday; times are 24h "HH:MM"
  weekly: {
    0: { open: '11:30', close: '20:00' },
    1: { open: '11:00', close: '21:00' },
    2: { open: '11:00', close: '21:00' },
    3: { open: '11:00', close: '21:00' },
    4: { open: '11:00', close: '21:00' },
    5: { open: '11:00', close: '22:00' },
    6: { open: '11:00', close: '22:00' }
  }
};
