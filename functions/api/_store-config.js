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

// Courier pickup address (Uber Direct + DoorDash Drive)
export const STORE_PICKUP = {
  name: 'Korean BBQ',
  street: '1170 Woodruff Rd',
  apt: '',
  city: 'Greenville',
  state: 'SC',
  zip: '29607',
  country: 'US',
  phoneE164: '+18642860505',
  phoneDisplay: '(864) 286-0505'
};

// 1170 Woodruff Rd, Greenville, SC 29607 — OSM verified POI (corner of Woodruff Rd & Miller Rd)
export const STORE_ORIGIN = {
  latitude: 34.824819,
  longitude: -82.2961615
};

// Display hours (local America/New_York). Supports multiple intervals per day for lunch/dinner break.
export const STORE_HOURS = {
  timezone: 'America/New_York',
  // 0 = Sunday … 6 = Saturday; times are 24h "HH:MM"
  weekly: {
    0: [{ open: '11:00', close: '20:30' }],
    1: [],
    2: [{ open: '11:00', close: '14:30' }, { open: '17:00', close: '21:00' }],
    3: [{ open: '11:00', close: '14:30' }, { open: '17:00', close: '21:00' }],
    4: [{ open: '11:00', close: '14:30' }, { open: '17:00', close: '21:00' }],
    5: [{ open: '11:00', close: '14:30' }, { open: '17:00', close: '21:00' }],
    6: [{ open: '11:00', close: '21:00' }]
  }
};
