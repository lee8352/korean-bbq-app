/**
 * Korean BBQ — App shell controller (vanilla ES modules, no build step).
 * - Zero-flicker surgical DOM updates on +Add / stepper / photo pins / options / dropdown
 * - Full-bleed banner with integrated live Open/4.6★/Address/Phone dock → Menu immediately below
 * - Chef JK-style full-bleed item detail photo with 3–4 non-overlapping floating callout pins
 * - In-app browser (KakaoTalk/Instagram) Open-in-Chrome install flow + bottom QR & Share + Install App
 */
import { MENU_CATEGORIES, MENU_ITEMS, findMenuItem } from '../data/menu.js';
import { APP_CONFIG, apiUrl, assetUrl, isNativeApp } from './config.js';
import {
  cart,
  onCartChange,
  cartCount,
  cartSubtotalCents,
  cartKeyFor,
  loadCustomerProfile,
  saveCustomerProfile,
  loadOrders,
  persistDeliveryDetailsKeys,
  loadDeliveryDetailsKeys
} from './cart.js';
import {
  openCheckout,
  formatProviderName,
  openReceiptModal,
  openDirectPricingModal,
  TAX_POPOVER_TEXT,
  SERVICE_FEE_POPOVER_TEXT
} from './checkout.js';
import {
  esc,
  money,
  computeOrderPricing,
  normalizeFeeConfig,
  normalizeTaxConfig,
  formatOnlineServiceFeeLabel
} from './util.js';

const $app = document.getElementById('app');
const $view = document.getElementById('view');
const $desktopCart = document.getElementById('desktop-cart');
const $sheetRoot = document.getElementById('sheet-root');
const $badge = document.getElementById('cart-badge');
const $status = document.getElementById('open-status');
const $pwaBanner = document.getElementById('pwa-banner');

const savedProfile = loadCustomerProfile();
const savedAddr = (savedProfile && savedProfile.address) || {};
const savedDetails = loadDeliveryDetailsKeys();
const hasSavedCompleteAddr = Boolean(
  savedAddr.street && savedAddr.city && /^[A-Z]{2}$/.test(savedAddr.state || '') && /^\d{5}$/.test(savedAddr.zip || '')
);

function makeUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : ((r & 0x3) | 0x8)).toString(16);
  });
}

async function postJson(path, body) {
  const res = await fetch(apiUrl(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return res.json().catch(() => ({ ok: false, error: 'Unexpected server response.' }));
}

const initLat = Number.isFinite(savedAddr.lat) ? savedAddr.lat : savedDetails.deliveryLat;
const initLng = Number.isFinite(savedAddr.lng) ? savedAddr.lng : savedDetails.deliveryLng;

const state = {
  tab: 'menu',
  activeCategory: MENU_CATEGORIES[0].id,
  catDropdownOpen: false,
  squareConfig: null,
  deferredInstallPrompt: null,
  promoCode: '',
  trayTaxPopOpen: false,
  trayFeePopOpen: false,
  openInfo: { open: false, text: '—' },
  fulfillment: {
    mode: 'PICKUP',
    showManualAddress: false,
    address: {
      street: savedAddr.street || '',
      apt: savedAddr.apt || '',
      city: savedAddr.city || 'Greenville',
      state: savedAddr.state || 'SC',
      zip: savedAddr.zip || '',
      lat: Number.isFinite(initLat) ? initLat : null,
      lng: Number.isFinite(initLng) ? initLng : null,
      placeId: savedAddr.placeId || '',
      verified: Boolean(savedAddr.verified && hasSavedCompleteAddr),
      formattedAddress: savedAddr.formattedAddress || '',
      addressType: savedAddr.addressType || savedDetails.addressType || 'House',
      gateCode: savedAddr.gateCode !== undefined ? savedAddr.gateCode : savedDetails.gateCode,
      dropoffMethod: (savedAddr.dropoffMethod || savedDetails.dropoffMethod) === 'Hand to me' ? 'Hand to me' : 'Leave at door',
      deliveryInstructions: savedAddr.deliveryInstructions !== undefined ? savedAddr.deliveryInstructions : savedDetails.deliveryInstructions,
      deliveryPhotoDataUrl: savedDetails.deliveryPhotoDataUrl || savedAddr.deliveryPhotoDataUrl || ''
    },
    quote: null,
    quoteLoading: false,
    quoteError: '',
    addressWarning: '',
    acSessionToken: makeUuid(),
    suggestions: []
  }
};

let trayAcTimer = null;
let trayQuoteTimer = null;
let trayQuoteSeq = 0;

const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches;

/* ── Open / closed status ─────────────────────────────────────── */
function storeNowParts() {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_CONFIG.store.timezone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const parts = Object.fromEntries(fmt.formatToParts(new Date()).map((p) => [p.type, p.value]));
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return { day, minutes: (Number(parts.hour) % 24) * 60 + Number(parts.minute) };
}
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const to12h = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

function normalizeDayIntervals(entry) {
  if (!Array.isArray(entry) || !entry.length) return [];
  if (typeof entry[0] === 'string') return entry.length >= 2 ? [[entry[0], entry[1]]] : [];
  return entry.filter((p) => Array.isArray(p) && p.length >= 2 && p[0] && p[1]);
}

function renderOpenStatus() {
  const { day, minutes } = storeNowParts();
  const intervals = normalizeDayIntervals(APP_CONFIG.store.hours[day]);
  const active = intervals.find(([o, c]) => minutes >= toMin(o) && minutes < toMin(c));
  const nextToday = !active ? intervals.find(([o]) => minutes < toMin(o)) : null;
  const open = Boolean(active);

  let text = 'Closed';
  if (active) {
    text = `Open · until ${to12h(active[1])}`;
  } else if (nextToday) {
    text = `Closed · opens ${to12h(nextToday[0])}`;
  } else {
    const shortDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (let offset = 1; offset <= 7; offset++) {
      const nd = (day + offset) % 7;
      const nIntervals = normalizeDayIntervals(APP_CONFIG.store.hours[nd]);
      if (nIntervals.length) {
        text = `Closed · opens ${shortDays[nd]} ${to12h(nIntervals[0][0])}`;
        break;
      }
    }
  }

  state.openInfo = { open, text, day };
  const cls = `status-pill ${open ? 'is-open' : 'is-closed'}`;
  const labelHtml = `${esc(text)} <span aria-hidden="true" style="font-size:10px;opacity:0.75">▾</span>`;
  if ($status) {
    $status.innerHTML = labelHtml;
    $status.className = cls;
  }
  const inlineStatus = $view && $view.querySelector('#menu-open-status');
  if (inlineStatus) {
    inlineStatus.innerHTML = labelHtml;
    inlineStatus.className = cls;
  }
}

function openHoursModal() {
  const s = APP_CONFIG.store;
  const { day: today } = storeNowParts();
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const order = [1, 2, 3, 4, 5, 6, 0]; // Mon → Sun
  const rows = order.map((d) => {
    const intervals = normalizeDayIntervals(s.hours[d]);
    const isToday = d === today;
    const hoursLabel = intervals.length
      ? intervals.map(([o, c]) => `${to12h(o)} – ${to12h(c)}`).join('<br/>')
      : 'Closed';
    return `<div class="hours-row ${isToday ? 'is-today' : ''}">
      <span>${dayNames[d]}${isToday ? '<span class="hours-today-tag">Today</span>' : ''}</span>
      <span style="text-align:right">${hoursLabel}</span>
    </div>`;
  }).join('');

  $sheetRoot.innerHTML = `<div class="sheet-backdrop" data-close>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Korean BBQ Store Hours">
      <button type="button" class="sheet-close" data-close aria-label="Close">×</button>
      <h2>Store Hours</h2>
      <div class="ko">${esc(s.name)}</div>
      <div class="hours-list">${rows}</div>
      <div class="info-card" style="font-size:13px;line-height:1.55">
        <div><strong>Address:</strong> <a href="${esc(s.mapsHref)}" target="_blank" rel="noopener">${esc(s.address)}</a></div>
        <div><strong>Phone:</strong> <a href="${esc(s.phoneHref)}">${esc(s.phoneDisplay)}</a></div>
      </div>
    </div></div>`;

  $sheetRoot.onclick = (e) => {
    if (e.target.matches('[data-close]')) closeSheet();
  };
}

/* ── Delivery Address Verification & Auto-Quote in Tray ───────── */
function isTrayAddressComplete() {
  const a = state.fulfillment.address;
  return (
    a.street.length >= 3 &&
    a.city.length >= 2 &&
    /^[A-Z]{2}$/.test(a.state) &&
    /^\d{5}$/.test(a.zip)
  );
}

function getTrayContainer() {
  return isDesktop() ? $desktopCart : $view;
}

function renderTraySuggestionsInDom() {
  const rootEl = getTrayContainer();
  const list = rootEl && rootEl.querySelector('#tray-ac-list');
  if (!list) return;
  const sugs = state.fulfillment.suggestions;
  if (!sugs.length) {
    list.hidden = true;
    list.innerHTML = '';
    return;
  }
  list.hidden = false;
  list.innerHTML = sugs.map((s, idx) => {
    const mi = Number.isFinite(s.distanceMeters) ? `${(s.distanceMeters / 1609.34).toFixed(1)} mi` : '';
    return `<button type="button" class="ac-item" data-tray-ac-idx="${idx}">
      <span>
        <strong>${esc(s.mainText || s.fullText)}</strong>
        ${s.secondaryText ? `<small>${esc(s.secondaryText)}</small>` : ''}
      </span>
      ${mi ? `<span class="ac-dist">${esc(mi)}</span>` : ''}
    </button>`;
  }).join('');
}

async function requestTraySuggestions(query) {
  if (query.trim().length < 3) {
    state.fulfillment.suggestions = [];
    return renderTraySuggestionsInDom();
  }
  const data = await postJson('/api/address-autocomplete', {
    action: 'suggest',
    input: query,
    sessionToken: state.fulfillment.acSessionToken
  });
  state.fulfillment.suggestions = (data && data.ok && Array.isArray(data.suggestions)) ? data.suggestions : [];
  renderTraySuggestionsInDom();
}

async function fetchTrayDeliveryQuote() {
  const f = state.fulfillment;
  if (state.squareConfig && state.squareConfig.deliveryEnabled === false) return;
  if (f.mode !== 'DELIVERY' || cart.lines.length === 0) return;
  const fc = normalizeFeeConfig(state.squareConfig && (state.squareConfig.feeConfig || state.squareConfig.feePlan));
  if (fc.deliveryMinOrderCents > 0 && cartSubtotalCents() < fc.deliveryMinOrderCents) {
    f.quote = null;
    f.quoteLoading = false;
    f.quoteError = '';
    refreshTrayPanels();
    return;
  }
  if (!isTrayAddressComplete()) {
    f.quote = null;
    f.quoteLoading = false;
    refreshTrayPanels();
    return;
  }
  const seq = ++trayQuoteSeq;
  f.quoteLoading = true;
  f.quoteError = '';
  refreshTrayPanels();

  const data = await postJson('/api/delivery-quote', {
    street: f.address.street,
    apt: f.address.apt,
    city: f.address.city,
    state: f.address.state,
    zip: f.address.zip,
    lat: f.address.lat,
    lng: f.address.lng,
    deliveryType: 'ASAP',
    subtotalCents: cartSubtotalCents(),
    tipCents: 0
  });

  if (seq !== trayQuoteSeq) return;
  f.quoteLoading = false;
  if (!data.ok) {
    f.quote = null;
    f.quoteError = data.error || 'Unable to deliver to this address.';
  } else {
    f.quote = data;
    f.address.formattedAddress = data.formattedAddress || f.address.formattedAddress;
    saveCustomerProfile({ address: { ...f.address } });
  }
  refreshTrayPanels();
}

function scheduleTrayAutoQuote() {
  if (trayQuoteTimer) clearTimeout(trayQuoteTimer);
  if (isTrayAddressComplete()) {
    trayQuoteTimer = setTimeout(() => fetchTrayDeliveryQuote(), 450);
  }
}

async function pickTraySuggestion(idx) {
  const f = state.fulfillment;
  const picked = f.suggestions[idx];
  f.suggestions = [];
  renderTraySuggestionsInDom();
  if (!picked) return;

  f.addressWarning = '';
  f.quoteLoading = true;
  refreshTrayPanels();

  const data = await postJson('/api/address-autocomplete', {
    action: 'details',
    placeId: picked.placeId,
    sessionToken: f.acSessionToken
  });
  f.acSessionToken = makeUuid();

  if (data && data.ok && data.address) {
    const a = data.address;
    const isVerified = Boolean(a.hasStreetNumber && a.hasZip);
    f.address = {
      street: a.street || picked.mainText || '',
      apt: a.apt || f.address.apt || '',
      city: a.city || 'Greenville',
      state: a.state || 'SC',
      zip: a.zip || '',
      lat: Number.isFinite(a.lat) ? a.lat : null,
      lng: Number.isFinite(a.lng) ? a.lng : null,
      placeId: a.placeId || picked.placeId || '',
      verified: isVerified,
      formattedAddress: a.formattedAddress || picked.fullText || ''
    };
    if (!isVerified) {
      f.quoteLoading = false;
      f.showManualAddress = true;
      f.addressWarning = 'Please include a complete street number and 5-digit ZIP code.';
      refreshTrayPanels();
      return;
    }
    f.showManualAddress = false;
    saveCustomerProfile({ address: { ...f.address } });
    refreshTrayPanels();
    fetchTrayDeliveryQuote();
  } else {
    f.quoteLoading = false;
    f.showManualAddress = true;
    f.addressWarning = (data && data.error) || 'Could not verify address. Please enter manually.';
    refreshTrayPanels();
  }
}

/* ── Menu Cards & Surgical Card Action Updates (Zero Flicker) ─── */
function hasRequiredVariants(it) {
  return Boolean((Array.isArray(it.options) && it.options.length) || (Array.isArray(it.choices) && it.choices.length));
}

function qtyInTray(id) {
  const line = cart.lines.find((l) => l.key === id);
  return line ? line.qty : 0;
}

function itemCardActionHtml(it) {
  if (it.online === false) return '';
  const reqVar = hasRequiredVariants(it);
  const inTrayQty = !reqVar ? qtyInTray(it.id) : 0;
  if (!reqVar && inTrayQty > 0) {
    return `<div class="qty" data-stop-card>
      <button type="button" data-dec="${esc(it.id)}" aria-label="Decrease">−</button>
      <span>${inTrayQty}</span>
      <button type="button" data-inc="${esc(it.id)}" aria-label="Increase">+</button>
    </div>`;
  }
  return `<button type="button" class="btn-add" data-quick-add="${esc(it.id)}">+ Add</button>`;
}

function syncMenuCardActionsInPlace() {
  if (state.tab !== 'menu') return;
  $view.querySelectorAll('[data-card-action]').forEach((slot) => {
    const it = findMenuItem(slot.dataset.cardAction);
    if (it) slot.innerHTML = itemCardActionHtml(it);
  });
}

function itemCard(it) {
  const hasPhoto = Boolean(it.image);
  const tags = (it.tags || []).map((t) => `<span class="tag ${t === 'signature' ? 'tag-signature' : ''}">${esc(t)}</span>`).join('');
  const spicy = it.spicy ? `<span class="spicy-pill" aria-label="Spicy level ${it.spicy}">${'🌶'.repeat(it.spicy)}</span>` : '';
  const priceText = it.online === false
    ? 'Call to order'
    : (Array.isArray(it.options) && it.options.length ? `From ${money(it.cents)}` : money(it.cents));

  return `<article class="item-card ${hasPhoto ? '' : 'is-text-only'}" data-item="${esc(it.id)}">
    ${hasPhoto ? `<div class="item-media">
      <img src="${esc(assetUrl(it.image))}" alt="${esc(it.name)}" loading="lazy" />
      ${tags || spicy ? `<div class="item-media-badges">${tags}${spicy}</div>` : ''}
    </div>` : ''}
    <div class="item-content">
      ${!hasPhoto && (tags || spicy) ? `<div style="display:flex;gap:5px;margin-bottom:5px">${tags}${spicy}</div>` : ''}
      <div class="item-title-row">
        <h3>${esc(it.name)}</h3>
      </div>
      ${it.nameKo ? `<div class="ko">${esc(it.nameKo)}</div>` : ''}
      ${it.description ? `<p class="desc">${esc(it.description)}</p>` : ''}
      <div class="item-foot">
        <span class="price">${priceText}</span>
        <span data-card-action="${esc(it.id)}">${itemCardActionHtml(it)}</span>
      </div>
    </div>
  </article>`;
}

function buildStaticMapUrl(addr) {
  const qs = new URLSearchParams();
  const full = addr.formattedAddress || [addr.street, addr.city, addr.state, addr.zip].filter(Boolean).join(', ');
  if (full) qs.set('address', full);
  if (Number.isFinite(addr.lat) && Number.isFinite(addr.lng)) {
    qs.set('lat', String(addr.lat));
    qs.set('lng', String(addr.lng));
  }
  return apiUrl(`/api/maps/static?${qs.toString()}`);
}

function buildDeliverySummaryLine(a) {
  const cityState = [a.city, a.state].filter(Boolean).join(', ');
  const parts = [];
  if (cityState) parts.push(cityState);
  parts.push(a.addressType || 'House');
  parts.push(a.dropoffMethod === 'Hand to me' ? 'Hand to me' : 'Leave at door');
  if (a.gateCode) parts.push(`Gate #${a.gateCode}`);
  return parts.join(' · ');
}

function compressPhotoFileToDataUrl(file, maxSide = 720, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function openDeliveryDetailsSheet() {
  const f = state.fulfillment;
  const origAddrKey = `${f.address.street}|${f.address.city}|${f.address.state}|${f.address.zip}|${f.address.lat}|${f.address.lng}`;
  const draft = {
    street: f.address.street || '',
    apt: f.address.apt || '',
    city: f.address.city || 'Greenville',
    state: f.address.state || 'SC',
    zip: f.address.zip || '',
    lat: Number.isFinite(f.address.lat) ? f.address.lat : null,
    lng: Number.isFinite(f.address.lng) ? f.address.lng : null,
    placeId: f.address.placeId || '',
    verified: Boolean(f.address.verified),
    formattedAddress: f.address.formattedAddress || '',
    addressType: f.address.addressType || 'House',
    gateCode: f.address.gateCode || '',
    dropoffMethod: f.address.dropoffMethod === 'Hand to me' ? 'Hand to me' : 'Leave at door',
    deliveryInstructions: f.address.deliveryInstructions || '',
    deliveryPhotoDataUrl: f.address.deliveryPhotoDataUrl || ''
  };

  let editingAddr = !draft.street;
  let acSuggestions = [];
  let acTimer = null;
  let sheetSessionToken = makeUuid();
  let mapFailed = false;

  const pinSvg = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 10.5L12 3l9 7.5" />
    <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
  </svg>`;

  const renderMapInner = () => {
    const hasLocation = Boolean(draft.street || (Number.isFinite(draft.lat) && Number.isFinite(draft.lng)));
    if (!hasLocation || mapFailed) {
      return `<div class="dd-map-fallback">
        <div class="dd-map-pin-wrap">${pinSvg}</div>
        <span class="dd-map-hint">${hasLocation ? 'Enable Maps Static API for live Google Map' : 'Search your address to preview map'}</span>
      </div>`;
    }
    const src = buildStaticMapUrl(draft);
    return `<img class="dd-map-img" src="${esc(src)}" alt="Delivery map preview" />`;
  };

  const wireMapError = () => {
    const img = $sheetRoot.querySelector('.dd-map-img');
    if (img) {
      img.addEventListener('error', () => {
        mapFailed = true;
        const mapBox = $sheetRoot.querySelector('#dd-map-card');
        if (mapBox) mapBox.innerHTML = renderMapInner();
      });
    }
  };

  const renderPhotoRow = () => {
    if (draft.deliveryPhotoDataUrl) {
      return `<div class="dd-photo-preview-row">
        <img src="${esc(draft.deliveryPhotoDataUrl)}" alt="Delivery area preview" class="dd-photo-thumb" />
        <div class="dd-photo-copy">
          <strong>Delivery area photo saved</strong>
          <small>Saved locally for reference (demo preview).</small>
        </div>
        <div class="dd-photo-actions">
          <button type="button" class="dd-pill-btn" data-dd-add-photo>Change</button>
          <button type="button" class="dd-link-danger" data-dd-remove-photo>Remove</button>
        </div>
      </div>`;
    }
    return `<div class="dd-photo-empty-row">
      <div class="dd-photo-copy">
        <strong>Delivery Area</strong>
        <small>Add a photo for your shopper</small>
      </div>
      <button type="button" class="dd-pill-btn" data-dd-add-photo>Add photo</button>
    </div>`;
  };

  const renderAddressBlock = () => {
    const mainLine = draft.street || 'No address selected';
    const subLine = [draft.city, draft.state, draft.zip].filter(Boolean).join(', ');
    if (editingAddr) {
      return `<div class="dd-addr-edit">
        <div class="ac-wrap">
          <label class="dd-label" for="dd-street-input">Search street address</label>
          <div class="dd-search-row">
            <input id="dd-street-input" class="dd-input" autocomplete="street-address" placeholder="Enter your delivery address…" value="${esc(draft.street)}" />
            ${draft.street ? '<button type="button" class="dd-pill-btn" data-dd-cancel-addr>Cancel</button>' : ''}
          </div>
          <div id="dd-ac-list" class="ac-list" hidden></div>
        </div>
      </div>`;
    }
    return `<div class="dd-addr-row">
      <div class="dd-addr-copy">
        <strong>${esc(mainLine)}</strong>
        <small>${esc(subLine || 'Tap Change to verify address')}</small>
      </div>
      <button type="button" class="dd-pill-btn" data-dd-edit-addr>Change</button>
    </div>`;
  };

  const renderSheet = () => {
    const isLeave = draft.dropoffMethod !== 'Hand to me';
    $sheetRoot.innerHTML = `<div class="sheet-backdrop" data-close>
      <div class="sheet dd-sheet" role="dialog" aria-modal="true" aria-label="Delivery details">
        <div class="dd-header">
          <button type="button" class="dd-close-btn" data-close aria-label="Close">×</button>
          <h2>Delivery details</h2>
          <span class="dd-header-spacer" aria-hidden="true"></span>
        </div>

        <div id="dd-map-card" class="dd-map-card">${renderMapInner()}</div>

        <div id="dd-addr-slot" class="dd-section">${renderAddressBlock()}</div>

        <div class="dd-section">
          <label class="dd-label" for="dd-address-type">Address type</label>
          <select id="dd-address-type" class="dd-select">
            ${['House', 'Apartment', 'Business', 'Hotel', 'Other'].map((t) => `<option value="${t}" ${draft.addressType === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </div>

        <div class="dd-section">
          <label class="dd-label" for="dd-gate-code">Gate code <span class="dd-opt">(optional)</span></label>
          <input id="dd-gate-code" class="dd-input" placeholder="e.g. #1234" maxlength="32" value="${esc(draft.gateCode)}" />
        </div>

        <div class="dd-section" id="dd-photo-slot">
          ${renderPhotoRow()}
          <input id="dd-photo-input" type="file" accept="image/*" hidden />
        </div>

        <div class="dd-section">
          <div class="dd-label">Delivery instructions</div>
          <div class="dd-method-pills" role="tablist" aria-label="Drop-off preference">
            <button type="button" class="dd-method-pill ${isLeave ? 'is-active' : ''}" data-dd-method="Leave at door">Leave at door</button>
            <button type="button" class="dd-method-pill ${!isLeave ? 'is-active' : ''}" data-dd-method="Hand to me">Hand to me</button>
          </div>
          <label class="dd-label" for="dd-extra-instr" style="margin-top:10px">Additional instructions <span class="dd-opt">(optional)</span></label>
          <input id="dd-extra-instr" class="dd-input" maxlength="200" placeholder="Ring doorbell, side porch, leave by black mat…" value="${esc(draft.deliveryInstructions)}" />
        </div>

        <div id="dd-err-slot"></div>

        <button type="button" class="btn btn-primary btn-block dd-done-btn" data-dd-done>Done</button>
      </div>
    </div>`;

    wireMapError();
    wireSheetInputs();
  };

  const renderAcList = () => {
    const list = $sheetRoot.querySelector('#dd-ac-list');
    if (!list) return;
    if (!acSuggestions.length) {
      list.hidden = true;
      list.innerHTML = '';
      return;
    }
    list.hidden = false;
    list.innerHTML = acSuggestions.map((s, idx) => {
      const mi = Number.isFinite(s.distanceMeters) ? `${(s.distanceMeters / 1609.34).toFixed(1)} mi` : '';
      return `<button type="button" class="ac-item" data-dd-ac-idx="${idx}">
        <span>
          <strong>${esc(s.mainText || s.fullText)}</strong>
          ${s.secondaryText ? `<small>${esc(s.secondaryText)}</small>` : ''}
        </span>
        ${mi ? `<span class="ac-dist">${esc(mi)}</span>` : ''}
      </button>`;
    }).join('');
  };

  const wireSheetInputs = () => {
    const streetInp = $sheetRoot.querySelector('#dd-street-input');
    if (streetInp) {
      streetInp.addEventListener('input', () => {
        draft.street = streetInp.value.trim();
        if (acTimer) clearTimeout(acTimer);
        const q = streetInp.value.trim();
        if (q.length < 3) {
          acSuggestions = [];
          return renderAcList();
        }
        acTimer = setTimeout(async () => {
          const data = await postJson('/api/address-autocomplete', {
            action: 'suggest',
            input: q,
            sessionToken: sheetSessionToken
          });
          acSuggestions = (data && data.ok && Array.isArray(data.suggestions)) ? data.suggestions : [];
          renderAcList();
        }, 200);
      });
    }

    const typeSel = $sheetRoot.querySelector('#dd-address-type');
    if (typeSel) typeSel.addEventListener('change', () => { draft.addressType = typeSel.value; });

    const gateInp = $sheetRoot.querySelector('#dd-gate-code');
    if (gateInp) gateInp.addEventListener('input', () => { draft.gateCode = gateInp.value.trim(); });

    const extraInp = $sheetRoot.querySelector('#dd-extra-instr');
    if (extraInp) extraInp.addEventListener('input', () => { draft.deliveryInstructions = extraInp.value; });

    const photoInp = $sheetRoot.querySelector('#dd-photo-input');
    if (photoInp) {
      photoInp.addEventListener('change', async () => {
        const file = photoInp.files && photoInp.files[0];
        if (!file) return;
        try {
          draft.deliveryPhotoDataUrl = await compressPhotoFileToDataUrl(file);
          const slot = $sheetRoot.querySelector('#dd-photo-slot');
          if (slot) {
            slot.innerHTML = `${renderPhotoRow()}<input id="dd-photo-input" type="file" accept="image/*" hidden />`;
            wireSheetInputs();
          }
        } catch (err) {
          const errSlot = $sheetRoot.querySelector('#dd-err-slot');
          if (errSlot) errSlot.innerHTML = `<div class="notice error">${esc(err.message || 'Could not attach photo.')}</div>`;
        }
      });
    }
  };

  renderSheet();

  $sheetRoot.onclick = async (e) => {
    const t = e.target;
    if (t.matches('[data-close]')) return closeSheet();

    if (t.closest('[data-dd-edit-addr]')) {
      editingAddr = true;
      const slot = $sheetRoot.querySelector('#dd-addr-slot');
      if (slot) {
        slot.innerHTML = renderAddressBlock();
        wireSheetInputs();
        const inp = $sheetRoot.querySelector('#dd-street-input');
        if (inp) { inp.focus(); inp.select(); }
      }
      return;
    }

    if (t.closest('[data-dd-cancel-addr]')) {
      editingAddr = false;
      acSuggestions = [];
      const slot = $sheetRoot.querySelector('#dd-addr-slot');
      if (slot) slot.innerHTML = renderAddressBlock();
      return;
    }

    const acItem = t.closest('[data-dd-ac-idx]');
    if (acItem) {
      const picked = acSuggestions[Number(acItem.dataset.ddAcIdx)];
      acSuggestions = [];
      renderAcList();
      if (!picked) return;
      const data = await postJson('/api/places/details', {
        placeId: picked.placeId,
        sessionToken: sheetSessionToken
      });
      sheetSessionToken = makeUuid();
      if (data && data.ok && data.address) {
        const a = data.address;
        draft.street = a.street || picked.mainText || '';
        draft.apt = a.apt || draft.apt || '';
        draft.city = a.city || 'Greenville';
        draft.state = a.state || 'SC';
        draft.zip = a.zip || '';
        draft.lat = Number.isFinite(a.lat) ? a.lat : null;
        draft.lng = Number.isFinite(a.lng) ? a.lng : null;
        draft.placeId = a.placeId || picked.placeId || '';
        draft.verified = Boolean(a.hasStreetNumber && a.hasZip);
        draft.formattedAddress = a.formattedAddress || picked.fullText || '';
        editingAddr = false;
        mapFailed = false;
        const slot = $sheetRoot.querySelector('#dd-addr-slot');
        if (slot) slot.innerHTML = renderAddressBlock();
        const mapBox = $sheetRoot.querySelector('#dd-map-card');
        if (mapBox) {
          mapBox.innerHTML = renderMapInner();
          wireMapError();
        }
        const errSlot = $sheetRoot.querySelector('#dd-err-slot');
        if (errSlot) errSlot.innerHTML = '';
      } else {
        const errSlot = $sheetRoot.querySelector('#dd-err-slot');
        if (errSlot) errSlot.innerHTML = `<div class="notice error">${esc((data && data.error) || 'Could not load address details.')}</div>`;
      }
      return;
    }

    const methodBtn = t.closest('[data-dd-method]');
    if (methodBtn) {
      draft.dropoffMethod = methodBtn.dataset.ddMethod === 'Hand to me' ? 'Hand to me' : 'Leave at door';
      $sheetRoot.querySelectorAll('[data-dd-method]').forEach((b) => b.classList.toggle('is-active', b === methodBtn));
      return;
    }

    if (t.closest('[data-dd-add-photo]')) {
      const inp = $sheetRoot.querySelector('#dd-photo-input');
      if (inp) inp.click();
      return;
    }

    if (t.closest('[data-dd-remove-photo]')) {
      draft.deliveryPhotoDataUrl = '';
      const slot = $sheetRoot.querySelector('#dd-photo-slot');
      if (slot) {
        slot.innerHTML = `${renderPhotoRow()}<input id="dd-photo-input" type="file" accept="image/*" hidden />`;
        wireSheetInputs();
      }
      return;
    }

    if (t.closest('[data-dd-done]')) {
      if (!draft.street || !draft.zip) {
        const errSlot = $sheetRoot.querySelector('#dd-err-slot');
        if (errSlot) errSlot.innerHTML = '<div class="notice error">Please select a verified delivery address before continuing.</div>';
        editingAddr = true;
        const slot = $sheetRoot.querySelector('#dd-addr-slot');
        if (slot) {
          slot.innerHTML = renderAddressBlock();
          wireSheetInputs();
          const inp = $sheetRoot.querySelector('#dd-street-input');
          if (inp) inp.focus();
        }
        return;
      }

      const nextAddrKey = `${draft.street}|${draft.city}|${draft.state}|${draft.zip}|${draft.lat}|${draft.lng}`;
      f.address = { ...draft, deliveryInstructions: draft.deliveryInstructions.trim() };
      f.addressWarning = '';
      f.showManualAddress = false;
      saveCustomerProfile({
        address: {
          ...f.address,
          deliveryPhotoDataUrl: ''
        }
      });
      persistDeliveryDetailsKeys(f.address);
      closeSheet();
      refreshTrayPanels();
      if (nextAddrKey !== origAddrKey || !f.quote) {
        f.quote = null;
        fetchTrayDeliveryQuote();
      }
    }
  };
}

function renderTrayFulfillmentHtml() {
  const f = state.fulfillment;
  const deliveryEnabled = !(state.squareConfig && state.squareConfig.deliveryEnabled === false);
  const feeConfig = normalizeFeeConfig(state.squareConfig && (state.squareConfig.feeConfig || state.squareConfig.feePlan));
  const minOrderCents = feeConfig.deliveryMinOrderCents;
  const pickupFeeStr = money(feeConfig.pickupFeeFlatCents);
  const isDelivery = deliveryEnabled && f.mode === 'DELIVERY';
  const a = f.address;

  let bodyHtml = '';
  if (!isDelivery) {
    bodyHtml = `<div style="font-size:12.5px;color:var(--ink-soft);padding:2px 2px 0">
      <strong>Pickup:</strong> ${esc(APP_CONFIG.store.address)} · ~20 min
    </div>`;
  } else {
    const hasAddr = Boolean(a.street);
    const line1 = hasAddr ? a.street : 'Add delivery address';
    const line2 = hasAddr ? buildDeliverySummaryLine(a) : 'Tap Change to enter address & instructions';
    const sub = cartSubtotalCents();

    let quoteHtml = '';
    if (f.addressWarning) {
      quoteHtml = `<div class="notice error">${esc(f.addressWarning)}</div>`;
    } else if (f.quoteError) {
      quoteHtml = `<div class="notice error">${esc(f.quoteError)}</div>`;
    } else if (minOrderCents > 0 && sub < minOrderCents) {
      quoteHtml = `<div class="min-order-banner">
        <strong>Add ${money(minOrderCents - sub)} more for delivery</strong>
        <span>${money(minOrderCents)} minimum for delivery orders. Courier quotes resume once reached.</span>
        <div class="min-order-actions">
          <button type="button" class="is-primary" data-add-sides-drinks>+ Add Sides &amp; Drinks</button>
          <button type="button" data-switch-pickup>Switch to Pickup (${esc(pickupFeeStr)})</button>
        </div>
      </div>`;
    }

    bodyHtml = `<div class="dd-summary-card" data-open-delivery-details role="button" tabindex="0" aria-label="Edit delivery details">
      <div class="dd-summary-copy">
        <strong>${esc(line1)}</strong>
        <small>${esc(line2)}</small>
      </div>
      <button type="button" class="dd-pill-btn" data-open-delivery-details>Change</button>
    </div>${quoteHtml}`;
  }

  return `<div class="tray-fulfill-box">
    ${deliveryEnabled ? `<div class="mode-toggle" style="margin:0 0 10px" role="tablist" aria-label="Order type">
      <button type="button" data-tray-mode="PICKUP" class="${!isDelivery ? 'is-active' : ''}">Pickup</button>
      <button type="button" data-tray-mode="DELIVERY" class="${isDelivery ? 'is-active' : ''}">Delivery</button>
    </div>` : `<div style="display:flex;align-items:center;justify-content:space-between;margin:0 0 6px">
      <span style="font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--ink)">Pickup Only</span>
      <span style="font-size:11.5px;color:var(--muted)">Delivery currently unavailable</span>
    </div>`}
    ${bodyHtml}
  </div>`;
}

function renderTrayBody({ compact = false } = {}) {
  const deliveryEnabled = !(state.squareConfig && state.squareConfig.deliveryEnabled === false);
  const feeConfig = normalizeFeeConfig(state.squareConfig && (state.squareConfig.feeConfig || state.squareConfig.feePlan));
  const taxConfig = normalizeTaxConfig(state.squareConfig && state.squareConfig.taxConfig);
  const minOrderCents = feeConfig.deliveryMinOrderCents;
  const count = cartCount();

  if (cart.lines.length === 0) {
    return `<div class="${compact ? 'cart-card' : ''}">
      ${compact ? '<div class="section-head" style="margin:0 0 10px"><h2 class="section-title" style="font-size:19px">My Tray</h2><span class="section-sub">0 items</span></div>' : '<h2 class="section-title">My Tray</h2>'}
      <div class="empty">
        Your tray is empty.<br/>
        <span style="font-size:12.5px">Tap <strong>+ Add</strong> on any dish to start your order.</span>
        ${compact ? '' : '<br/><br/><button type="button" class="btn btn-primary" data-go="menu">Browse Menu</button>'}
      </div>
    </div>`;
  }

  const f = state.fulfillment;
  const isDelivery = deliveryEnabled && f.mode === 'DELIVERY';
  const sub = cartSubtotalCents();
  const hasQuote = Boolean(isDelivery && f.quote && Number.isFinite(Number(f.quote.feeCents)));
  const quotedDeliveryFeeCents = hasQuote ? Math.max(0, Math.round(Number(f.quote.feeCents))) : 0;
  const pricing = computeOrderPricing({
    subtotalCents: sub,
    promoDiscountCents: 0,
    deliveryFeeCents: quotedDeliveryFeeCents,
    tipCents: 0,
    orderType: isDelivery ? 'DELIVERY' : 'PICKUP',
    feeConfig,
    taxConfig
  });
  const serviceFeeLabel = formatOnlineServiceFeeLabel(feeConfig, isDelivery);
  const belowMin = isDelivery && minOrderCents > 0 && sub < minOrderCents;
  const blocked = isDelivery && (belowMin || !f.quote || f.quoteLoading);
  const btnLabel = blocked
    ? (belowMin
      ? `Min. ${money(minOrderCents)} for Delivery`
      : (f.quoteLoading ? 'Loading Checkout…' : 'Enter Delivery Address'))
    : 'Checkout';
  const popPrefix = compact ? 'dt' : 'mt';
  const delFeeDisplay = hasQuote
    ? money(quotedDeliveryFeeCents)
    : (belowMin
      ? `<span style="color:var(--muted);font-size:12.5px">Min. ${money(minOrderCents)}</span>`
      : (f.quoteLoading
        ? '<span style="color:var(--muted);font-size:12.5px">Calculating…</span>'
        : '<span style="color:var(--muted);font-size:12.5px">Enter address</span>'));

  const lines = cart.lines.map((l) => `<div class="cart-line">
      <div class="grow">
        <strong>${esc(l.name)}</strong>
        <div class="ko">${money(l.cents)} × ${l.qty} · ${money(l.cents * l.qty)}</div>
      </div>
      <div class="qty">
        <button type="button" data-dec="${esc(l.key)}" aria-label="Decrease quantity">−</button>
        <span>${l.qty}</span>
        <button type="button" data-inc="${esc(l.key)}" aria-label="Increase quantity">+</button>
      </div>
    </div>`).join('');

  return `<div class="cart-card">
    <div class="section-head" style="margin:0 0 10px">
      <h2 class="section-title" style="font-size:${compact ? '19px' : '21px'}">My Tray</h2>
      <div class="tray-head-actions">
        <span class="section-sub">${count} ${count === 1 ? 'item' : 'items'}</span>
        <button type="button" class="btn-clear-tray" data-clear-tray>Clear</button>
      </div>
    </div>

    ${renderTrayFulfillmentHtml()}
    ${lines}

    <div class="totals">
      <div><span>Subtotal</span><span>${money(sub)}</span></div>
      <div>
        <button type="button" class="fee-info-btn" data-tray-toggle-pop="tax" aria-expanded="${state.trayTaxPopOpen}" aria-controls="${popPrefix}-tax-pop">
          <span>Tax</span><span class="fee-info-glyph" aria-hidden="true">ⓘ</span>
        </button>
        <span>${money(pricing.taxCents)}</span>
      </div>
      <div id="${popPrefix}-tax-pop" class="tax-popover" ${state.trayTaxPopOpen ? '' : 'hidden'}>${esc(TAX_POPOVER_TEXT)}</div>
      ${pricing.guestServiceFeeCents > 0 ? `
        <div>
          <button type="button" class="fee-info-btn" data-tray-toggle-pop="fee" aria-expanded="${state.trayFeePopOpen}" aria-controls="${popPrefix}-fee-pop">
            <span>${esc(serviceFeeLabel)}</span><span class="fee-info-glyph" aria-hidden="true">ⓘ</span>
          </button>
          <span>${money(pricing.guestServiceFeeCents)}</span>
        </div>
        <div id="${popPrefix}-fee-pop" class="tax-popover" ${state.trayFeePopOpen ? '' : 'hidden'}>
          ${esc(SERVICE_FEE_POPOVER_TEXT)}
          <button type="button" class="tax-popover-link" data-tray-direct-pricing>How we compare ⓘ</button>
        </div>
      ` : ''}
      ${isDelivery ? `<div><span>Delivery fee</span><span>${delFeeDisplay}</span></div>` : ''}
      <div class="grand"><span>${isDelivery && !hasQuote ? 'Est. Total (before delivery)' : 'Total'}</span><span>${money(pricing.totalCents)}</span></div>
    </div>

    <button type="button" class="btn btn-primary btn-block" data-checkout ${blocked ? 'disabled' : ''}>
      ${esc(btnLabel)}
    </button>
  </div>`;
}

function renderDesktopCart() {
  if (!$desktopCart) return;
  $desktopCart.innerHTML = renderTrayBody({ compact: true });
}

function refreshTrayPanels() {
  renderDesktopCart();
  if (state.tab === 'cart' && !isDesktop()) {
    $view.innerHTML = viewCart();
  }
}

/* ── PWA Helpers, In-App Browser Detection & Modals ───────────── */
function isStandalonePwa() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function isAndroid() {
  return /Android/i.test(navigator.userAgent || '');
}

function isIosDevice() {
  const ua = navigator.userAgent || '';
  return /iP(hone|ad|od)/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isIosSafari() {
  const ua = navigator.userAgent || '';
  return isIosDevice() && /WebKit/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|KAKAOTALK|Instagram|FBAN|FBAV|Line/i.test(ua);
}

function isInAppBrowser() {
  return /KAKAOTALK|Instagram|FBAN|FBAV|Line|NAVER|WebView|; wv\)/i.test(navigator.userAgent || '');
}

function getShareUrl() {
  return APP_CONFIG.productionApiBase || window.location.origin;
}

function getAndroidChromeIntentUrl() {
  const clean = getShareUrl().replace(/^https?:\/\//i, '');
  return `intent://${clean}#Intent;scheme=https;package=com.android.chrome;end`;
}

function openQrModal() {
  const shareUrl = getShareUrl();
  $sheetRoot.innerHTML = `<div class="sheet-backdrop" data-close>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Share Korean BBQ">
      <button type="button" class="sheet-close" data-close aria-label="Close">×</button>
      <div class="qr-modal-box">
        <h2>Korean BBQ</h2>
        <div class="ko">Scan with any phone camera to open the ordering app</div>
        <div class="qr-frame">
          <img src="./assets/kbbq-qr.svg" alt="Korean BBQ Ordering QR Code" />
        </div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:14px;word-break:break-all">${esc(shareUrl)}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <button type="button" class="btn btn-primary" data-share-native>Share Link</button>
          <button type="button" class="btn btn-ghost" data-copy-link>Copy Link</button>
        </div>
        <div id="qr-share-msg"></div>
      </div>
    </div></div>`;

  $sheetRoot.onclick = async (e) => {
    if (e.target.matches('[data-close]')) return closeSheet();
    if (e.target.closest('[data-share-native]')) {
      if (navigator.share) {
        try {
          await navigator.share({
            title: 'Korean BBQ — Greenville, SC',
            text: 'Order authentic homestyle Korean BBQ & stews directly from Korean BBQ.',
            url: shareUrl
          });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        const msg = $sheetRoot.querySelector('#qr-share-msg');
        if (msg) msg.innerHTML = '<div class="notice success">Link copied to clipboard!</div>';
      } catch (err) {}
      return;
    }
    if (e.target.closest('[data-copy-link]')) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        const btn = e.target.closest('[data-copy-link]');
        if (btn) btn.textContent = 'Copied ✓';
      } catch (err) {
        const msg = $sheetRoot.querySelector('#qr-share-msg');
        if (msg) msg.innerHTML = `<div class="notice">${esc(shareUrl)}</div>`;
      }
    }
  };
}

async function openInstallExperience() {
  if (state.deferredInstallPrompt) {
    const promptEvent = state.deferredInstallPrompt;
    state.deferredInstallPrompt = null;
    promptEvent.prompt();
    await promptEvent.userChoice.catch(() => {});
    if ($pwaBanner) $pwaBanner.hidden = true;
    return;
  }

  const inApp = isInAppBrowser();
  const android = isAndroid();
  const ios = isIosDevice();
  const shareUrl = getShareUrl();

  let bodyHtml = '';
  if (inApp && android) {
    bodyHtml = `<div class="install-steps">
        <div style="margin-bottom:6px">In-app browsers (KakaoTalk, Instagram) block app installation. Open in <strong>Chrome</strong> with one tap below to install:</div>
        <div><strong>1.</strong> Tap <strong>Open in Chrome</strong> below.</div>
        <div><strong>2.</strong> Tap <strong>Install App</strong> (or Chrome menu <strong>⋮ → Install app</strong>).</div>
      </div>
      <a class="btn btn-primary btn-block" href="${esc(getAndroidChromeIntentUrl())}" style="margin-bottom:8px;text-decoration:none">Open in Chrome to Install</a>
      <button type="button" class="btn btn-ghost btn-block" data-copy-install-link>Copy Link Instead</button>`;
  } else if (inApp && ios) {
    bodyHtml = `<div class="install-steps">
        <div><strong>1.</strong> Tap the <strong>Safari / ···</strong> button at the bottom corner to open in <strong>Safari</strong>.</div>
        <div><strong>2.</strong> In Safari, tap <strong>Share (⎋)</strong> → <strong>Add to Home Screen</strong>.</div>
      </div>
      <button type="button" class="btn btn-primary btn-block" data-copy-install-link>Copy Link for Safari</button>`;
  } else if (ios) {
    bodyHtml = `<div class="install-steps">
        <div><strong>1.</strong> Tap the <strong>Share (⎋)</strong> button at the bottom of Safari.</div>
        <div><strong>2.</strong> Scroll down and tap <strong>Add to Home Screen</strong>.</div>
        <div><strong>3.</strong> Tap <strong>Add</strong> in the top-right corner.</div>
      </div>
      <button type="button" class="btn btn-primary btn-block" data-close>Got it</button>`;
  } else {
    bodyHtml = `<div class="install-steps">
        <div><strong>1.</strong> Tap the browser menu (<strong>⋮</strong>) in the top-right corner.</div>
        <div><strong>2.</strong> Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</div>
        <div style="font-size:12px;color:var(--muted);margin-top:6px">If Korean BBQ is already installed, open it directly from your Home Screen.</div>
      </div>
      <button type="button" class="btn btn-primary btn-block" data-close>Got it</button>`;
  }

  $sheetRoot.innerHTML = `<div class="sheet-backdrop" data-close>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Install Korean BBQ App">
      <button type="button" class="sheet-close" data-close aria-label="Close">×</button>
      <div class="qr-modal-box">
        <img src="./assets/icons/icon-192.png" alt="Korean BBQ" style="width:62px;height:62px;border-radius:15px;border:1px solid var(--line-strong);margin:0 auto 10px" />
        <h2>Install Korean BBQ App</h2>
        <div class="ko">Instant Home Screen access — no App Store needed</div>
        ${bodyHtml}
      </div>
    </div></div>`;

  $sheetRoot.onclick = async (e) => {
    if (e.target.matches('[data-close]')) return closeSheet();
    const cp = e.target.closest('[data-copy-install-link]');
    if (cp) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        cp.textContent = 'Link Copied ✓';
      } catch (err) {}
    }
  };
}

/* ── Views ────────────────────────────────────────────────────── */
function renderPromoStripHtml() {
  const p = APP_CONFIG.promo;
  if (!p || !p.enabled) return '';
  const sub = cartSubtotalCents();
  const min = Number(p.minSubtotalCents) || 2500;
  const pct = Math.max(0, Math.min(100, Math.round((sub / min) * 100)));
  const unlocked = sub >= min;
  const remaining = Math.max(0, min - sub);
  const applied = state.promoCode === p.code;

  let copyHtml = '';
  let ctaText = applied ? 'Applied ✓' : `Code: ${esc(p.code)}`;
  if (unlocked) {
    copyHtml = `<strong>$3 OFF unlocked!</strong><small>Code ${esc(p.code)}</small>`;
    ctaText = applied ? 'Applied ✓' : 'Apply';
  } else if (sub > 0) {
    copyHtml = `<strong>${esc(p.headline)}</strong><small>Add ${money(remaining)} more</small>`;
  } else {
    copyHtml = `<strong>${esc(p.headline)}</strong><small>Tap to apply</small>`;
  }

  return `<div class="promo-strip ${unlocked ? 'is-unlocked' : ''}" data-promo-banner role="button" tabindex="0" aria-label="${esc(p.headline)} promo code ${esc(p.code)}">
    <div class="promo-strip-main">
      <span class="promo-strip-badge">${unlocked ? 'Unlocked' : 'Promo'}</span>
      <span class="promo-strip-text">${copyHtml}</span>
    </div>
    <span class="promo-strip-cta">${ctaText}</span>
    <span class="promo-strip-progress" aria-hidden="true"><i style="width:${pct}%"></i></span>
  </div>`;
}

function syncPromoStripInPlace() {
  const slot = $view.querySelector('#promo-strip-slot');
  if (slot) slot.innerHTML = renderPromoStripHtml();
}

function viewMenu() {
  const s = APP_CONFIG.store;
  const curIdx = Math.max(0, MENU_CATEGORIES.findIndex((c) => c.id === state.activeCategory));
  const curCat = MENU_CATEGORIES[curIdx] || MENU_CATEGORIES[0];
  const curItems = MENU_ITEMS.filter((it) => it.category === curCat.id);
  const canInstall = !isNativeApp() && !isStandalonePwa();

  const dropdownItems = MENU_CATEGORIES.map((c) => {
    const cnt = MENU_ITEMS.filter((it) => it.category === c.id).length;
    const active = c.id === curCat.id;
    return `<button type="button" class="cat-dropdown-item ${active ? 'is-active' : ''}" data-select-cat="${c.id}">
      <span>${esc(c.name)} ${c.nameKo ? `<small>${esc(c.nameKo)}</small>` : ''}</span>
      <span class="cat-dropdown-count">${active ? '✓ ' : ''}${cnt}</span>
    </button>`;
  }).join('');

  return `
    <div class="hero-fullbleed">
      <img src="./assets/banner-wide.webp" alt="${esc(s.name)} — ${esc(s.locationLabel)}" />
      <div class="hero-info-dock">
        <div class="hero-info-top">
          <button type="button" id="menu-open-status" class="status-pill ${state.openInfo.open ? 'is-open' : 'is-closed'}" data-open-hours aria-label="View weekly hours">${esc(state.openInfo.text)} <span aria-hidden="true" style="font-size:10px;opacity:0.75">▾</span></button>
          <span class="store-strip-rating"><span class="star" aria-hidden="true">★</span> ${esc(s.ratingShort || '4.6 (1.1k+)')}</span>
        </div>
        <div class="hero-info-sub">
          <a href="${esc(s.mapsHref)}" target="_blank" rel="noopener">${esc(s.addressShort || s.address)}</a>
          <span aria-hidden="true">·</span>
          <a href="${esc(s.phoneHref)}">${esc(s.phoneDisplay)}</a>
        </div>
      </div>
      <div class="saekdong-bar" aria-hidden="true">
        <span></span><span></span><span></span><span></span><span></span><span></span>
      </div>
    </div>

    <div id="promo-strip-slot">${renderPromoStripHtml()}</div>

    <div class="cat-bar-sticky">
      <div class="cat-dropdown-row">
        <button type="button" class="cat-nav-arrow" data-step-cat="-1" ${curIdx === 0 ? 'disabled' : ''} aria-label="Previous category">‹</button>
        <button type="button" class="cat-dropdown-btn" data-toggle-cat-menu aria-expanded="${state.catDropdownOpen ? 'true' : 'false'}">
          <span class="cat-dropdown-label">
            <strong>${esc(curCat.name)}</strong>
            ${curCat.nameKo ? `<small>${esc(curCat.nameKo)}</small>` : ''}
          </span>
          <span class="cat-dropdown-meta">
            <span>${curItems.length}</span>
            <span class="cat-dropdown-caret" aria-hidden="true">▾</span>
          </span>
        </button>
        <button type="button" class="cat-nav-arrow" data-step-cat="1" ${curIdx === MENU_CATEGORIES.length - 1 ? 'disabled' : ''} aria-label="Next category">›</button>
        <div class="cat-dropdown-menu" data-cat-menu role="menu" ${state.catDropdownOpen ? '' : 'hidden'}>${dropdownItems}</div>
      </div>
    </div>

    <div class="menu-grid">
      ${curItems.length ? curItems.map(itemCard).join('') : '<div class="empty">Coming soon</div>'}
    </div>

    <footer class="app-utility-footer">
      <div class="app-utility-head">
        <div class="app-utility-brand">
          <img src="./assets/icons/icon-192.png" alt="${esc(s.name)}" />
          <div>
            <strong>${esc(s.name)} · ${esc(s.locationLabel)}</strong>
            <small>${esc(s.address)} · Direct Ordering</small>
          </div>
        </div>
      </div>
      <div class="app-utility-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-open-qr>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>
            <path d="M14 14h3v3h-3zM19 14h2v2h-2zM14 19h2v2h-2zM18 18h3v3h-3z"/>
          </svg>
          QR & Share
        </button>
        ${canInstall ? `<button type="button" class="btn btn-primary btn-sm" data-open-install>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 3v12m0 0l-4-4m4 4l4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>
          </svg>
          Install App
        </button>` : ''}
      </div>
    </footer>

    <div class="demo-footnote">* Consuming raw or undercooked meats, poultry, seafood, shellfish, or eggs may increase your risk of foodborne illness. Prices are subject to change without notice.</div>`;
}

function viewCart() {
  return renderTrayBody({ compact: false });
}

function viewOrders() {
  const orders = loadOrders();
  if (!orders.length) {
    return `<h2 class="section-title">Orders</h2>
      <div class="empty">
        No past orders on this device yet.<br/>
        <span style="font-size:12.5px">Completed orders appear here with live tracking and 1-click reorder.</span>
        <br/><br/><button type="button" class="btn btn-primary" data-go="menu">Start an Order</button>
      </div>`;
  }

  return `<h2 class="section-title">Orders</h2>${orders.map((o, idx) => {
    const isDel = o.orderType === 'DELIVERY';
    const providerLabel = o.delivery && o.delivery.provider ? formatProviderName(o.delivery.provider) : '';
    const trackingUrl = o.delivery && o.delivery.trackingUrl ? o.delivery.trackingUrl : '';
    const etaText = o.delivery && o.delivery.etaMinutes
      ? `Est. ~${o.delivery.etaMinutes} min`
      : (o.when || '');
    const itemsHtml = (o.items || []).map((i) => `<div>${esc(i.qty)}× ${esc(i.name)}</div>`).join('');

    return `<article class="order-card">
      <div class="order-card-head">
        <div>
          <strong style="font-size:16px">Order #${esc(o.orderShortCode || 'KBBQ')}</strong>
          <div class="ko" style="font-size:12px;color:var(--muted)">${esc(new Date(o.createdAt).toLocaleString())}</div>
        </div>
        <span class="order-pill ${isDel ? 'is-delivery' : ''}">${isDel ? 'Delivery' : 'Pickup'} · ${money(o.totalCents)}</span>
      </div>
      ${isDel && o.delivery ? `<div style="font-size:13px;color:var(--ink-soft);margin:6px 0">
        ${providerLabel ? `<div><strong>Courier:</strong> ${esc(providerLabel)}</div>` : ''}
        ${etaText ? `<div><strong>ETA:</strong> ${esc(etaText)}</div>` : ''}
        ${o.delivery.formattedAddress ? `<div><strong>Drop-off:</strong> ${esc(o.delivery.formattedAddress)}</div>` : ''}
      </div>` : (o.when ? `<div style="font-size:13px;color:var(--ink-soft);margin:4px 0"><strong>Pickup:</strong> ${esc(o.when)}</div>` : '')}
      ${trackingUrl ? `<div style="margin:12px 0 8px">
        <a class="btn-track" href="${esc(trackingUrl)}" target="_blank" rel="noopener">📍 Track Live Delivery</a>
      </div>` : ''}
      <div class="order-items">${itemsHtml || 'Order items saved'}</div>
      <div class="order-actions">
        <button type="button" class="btn btn-primary btn-sm" data-reorder="${idx}">↻ Reorder (1-Click)</button>
        <button type="button" class="btn btn-ghost btn-sm" data-view-receipt="${idx}">Receipt</button>
      </div>
    </article>`;
  }).join('')}`;
}

const VIEWS = { menu: viewMenu, cart: viewCart, orders: viewOrders };

function render() {
  if (!VIEWS[state.tab] || (state.tab === 'cart' && isDesktop())) {
    state.tab = 'menu';
  }
  if ($app) $app.classList.toggle('is-menu-tab', state.tab === 'menu');
  $view.innerHTML = VIEWS[state.tab]();
  document.querySelectorAll('.tab, .topnav-link').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.tab === state.tab);
  });
  renderDesktopCart();
}

export function go(tab, opts = {}) {
  const target = (tab === 'home' || !VIEWS[tab]) ? 'menu' : tab;
  state.tab = (target === 'cart' && isDesktop()) ? 'menu' : target;
  state.catDropdownOpen = false;
  if (opts.category) state.activeCategory = opts.category;
  render();
  window.scrollTo({ top: 0 });
}

function setDropdownOpenInPlace(open) {
  state.catDropdownOpen = open;
  const menu = $view.querySelector('[data-cat-menu]');
  const btn = $view.querySelector('[data-toggle-cat-menu]');
  if (menu) menu.hidden = !open;
  if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function selectCategoryById(cid, scrollToCat = true) {
  state.activeCategory = cid;
  state.catDropdownOpen = false;
  render();
  if (scrollToCat) {
    const bar = $view.querySelector('.cat-bar-sticky');
    if (bar && window.scrollY > bar.offsetTop) {
      window.scrollTo({ top: Math.max(0, bar.offsetTop - 10), behavior: 'smooth' });
    }
  }
}

/* ── Horizontal Swipe Between Menu Categories ─────────────────── */
let swipeStartX = 0;
let swipeStartY = 0;
let swipeActive = false;

$view.addEventListener('touchstart', (e) => {
  if (state.tab !== 'menu' || e.touches.length !== 1 || state.catDropdownOpen) return;
  swipeStartX = e.touches[0].clientX;
  swipeStartY = e.touches[0].clientY;
  swipeActive = true;
}, { passive: true });

$view.addEventListener('touchend', (e) => {
  if (!swipeActive || state.tab !== 'menu') return;
  swipeActive = false;
  const touch = e.changedTouches && e.changedTouches[0];
  if (!touch) return;
  const dx = touch.clientX - swipeStartX;
  const dy = touch.clientY - swipeStartY;
  if (Math.abs(dx) < 58 || Math.abs(dx) < Math.abs(dy) * 1.35) return;

  const curIdx = MENU_CATEGORIES.findIndex((c) => c.id === state.activeCategory);
  if (curIdx === -1) return;
  const nextIdx = dx < 0
    ? Math.min(MENU_CATEGORIES.length - 1, curIdx + 1)
    : Math.max(0, curIdx - 1);
  if (nextIdx === curIdx) return;

  selectCategoryById(MENU_CATEGORIES[nextIdx].id, true);
}, { passive: true });

/* ── 1-Click Reorder ──────────────────────────────────────────── */
function handleReorder(index) {
  const orders = loadOrders();
  const order = orders[index];
  if (!order) return;

  const restored = [];
  const rawCartLines = Array.isArray(order.cartLines) && order.cartLines.length ? order.cartLines : [];

  if (rawCartLines.length) {
    for (const line of rawCartLines) {
      const sep = String(line.key || '').indexOf('__');
      const baseId = sep === -1 ? line.key : line.key.slice(0, sep);
      const optLabel = sep === -1 ? '' : line.key.slice(sep + 2);
      const item = findMenuItem(baseId);
      if (!item || item.online === false) continue;
      let cents = item.cents;
      if (optLabel && Array.isArray(item.options)) {
        const opt = item.options.find((o) => o.label === optLabel);
        if (!opt) continue;
        cents = opt.cents;
      }
      restored.push({
        key: line.key,
        name: optLabel ? `${item.name} (${optLabel})` : item.name,
        cents,
        qty: Math.max(1, Math.min(50, Number(line.qty) || 1))
      });
    }
  } else if (Array.isArray(order.items)) {
    for (const si of order.items) {
      const m = String(si.name || '').match(/^(.*?)\s*\(([^)]+)\)$/);
      const baseName = m ? m[1].trim() : String(si.name || '').trim();
      const optLabel = m ? m[2].trim() : '';
      const item = MENU_ITEMS.find((x) => x.name === baseName);
      if (!item || item.online === false) continue;
      let cents = item.cents;
      if (optLabel && Array.isArray(item.options)) {
        const opt = item.options.find((o) => o.label === optLabel);
        if (opt) cents = opt.cents;
      }
      restored.push({
        key: cartKeyFor(item.id, optLabel),
        name: optLabel ? `${item.name} (${optLabel})` : item.name,
        cents,
        qty: Math.max(1, Math.min(50, Number(si.qty) || 1))
      });
    }
  }

  if (!restored.length) {
    alert('Items from this past order are no longer available on the current menu.');
    return;
  }

  state.fulfillment.mode = order.orderType === 'DELIVERY' ? 'DELIVERY' : 'PICKUP';
  cart.replaceAll(restored);
  if (!isDesktop()) go('cart');
  else renderDesktopCart();
  if (state.fulfillment.mode === 'DELIVERY' && isTrayAddressComplete()) {
    fetchTrayDeliveryQuote();
  }
}

/* ── Item Detail Sheet: Render ONCE, Zero-Flicker In-Place Updates ── */
function closeSheet() { $sheetRoot.innerHTML = ''; }

function openItemSheet(id) {
  const it = findMenuItem(id);
  if (!it) return;
  const variants = (Array.isArray(it.options) && it.options.length)
    ? it.options.map((o) => ({ label: o.label, cents: o.cents }))
    : (Array.isArray(it.choices) && it.choices.length ? it.choices.map((c) => ({ label: c, cents: it.cents })) : []);
  const requiresChoice = variants.length > 0;
  const pins = Array.isArray(it.pins) && it.pins.length ? it.pins : [];
  const includedList = Array.isArray(it.included) && it.included.length ? it.included : [];
  const hasPhotoPins = Boolean(it.image && pins.length);
  const rev = it.review || null;

  let selected = null;
  let qty = 1;

  // Render the modal DOM ONCE (prevents sheet animation replay / flicker on tap!)
  $sheetRoot.innerHTML = `<div class="sheet-backdrop" data-close>
    <div class="sheet ${it.image ? 'is-item-sheet' : ''}" role="dialog" aria-modal="true" aria-label="${esc(it.name)}">
      ${it.image ? `<div class="sheet-photo-wrap" data-toggle-pins>
        <button type="button" class="sheet-close-float" data-close aria-label="Close">×</button>
        <img class="sheet-hero-img" src="${esc(assetUrl(it.image))}" alt="${esc(it.name)}" />
        ${hasPhotoPins ? `
          <button type="button" class="photo-info-btn" aria-label="Show dish & banchan labels">ⓘ</button>
          <div class="photo-pins-layer">
            <span class="photo-hide-pill">Tap photo to hide</span>
            ${pins.map((p) => `<span class="photo-pin" style="left:${p.x}%;top:${p.y}%">${esc(p.label)}</span>`).join('')}
          </div>
        ` : ''}
      </div>` : '<button type="button" class="sheet-close" data-close aria-label="Close">×</button>'}

      <h2>${esc(it.name)}</h2>
      ${it.nameKo ? `<div class="ko" style="margin-bottom:4px">${esc(it.nameKo)}</div>` : ''}
      ${it.description ? `<p class="desc" style="-webkit-line-clamp:unset;margin:8px 0 10px">${esc(it.description)}</p>` : ''}

      ${!it.image && includedList.length ? `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px">
        ${includedList.map((label) => `<span class="tag">${esc(label)}</span>`).join('')}
      </div>` : ''}

      ${rev ? `<div class="review-card">
        <div class="review-head">
          <div>
            <div class="review-author">${esc(rev.author)}</div>
            ${rev.badge ? `<div class="review-badge">${esc(rev.badge)}</div>` : ''}
          </div>
          <div class="review-stars" aria-label="${rev.rating || 5} stars">${'★'.repeat(rev.rating || 5)}</div>
        </div>
        <p class="review-text">“${esc(rev.text)}”</p>
      </div>` : ''}

      ${requiresChoice ? `<div class="field opt-group" id="item-opt-group">
        <div class="field-label">
          <span>${it.options ? 'Choose Option' : 'Choose Style / Flavor'}</span>
          <span class="opt-required-pill" id="item-opt-pill">Required</span>
        </div>
        <div class="seg">${variants.map((v, i) => `<button type="button" data-variant="${i}">${esc(v.label)}${it.options ? `<small>${money(v.cents)}</small>` : ''}</button>`).join('')}</div>
        <div id="item-opt-err" style="color:var(--danger);font-size:12.5px;font-weight:600;margin-top:8px" hidden>Please select an option before adding to your tray.</div>
      </div>` : ''}

      ${it.online === false
        ? `<div class="notice">Please call ${esc(APP_CONFIG.store.phoneDisplay)} to order.</div>`
        : `<div style="display:flex;gap:12px;align-items:center;margin-top:14px">
            <div class="qty">
              <button type="button" data-q="-1" aria-label="Decrease">−</button>
              <span id="item-qty-val">${qty}</span>
              <button type="button" data-q="1" aria-label="Increase">+</button>
            </div>
            <button type="button" class="btn btn-primary" style="flex:1" id="item-add-btn" data-add>Add to Tray · ${money(it.cents)}</button>
          </div>`}
    </div></div>`;

  const syncSheetPrice = () => {
    const unit = selected ? selected.cents : it.cents;
    const qtyEl = $sheetRoot.querySelector('#item-qty-val');
    const addBtn = $sheetRoot.querySelector('#item-add-btn');
    if (qtyEl) qtyEl.textContent = String(qty);
    if (addBtn) addBtn.textContent = `Add to Tray · ${money(unit * qty)}`;
  };

  $sheetRoot.onclick = (e) => {
    const t = e.target;
    if (t.matches('[data-close]')) return closeSheet();

    const photoWrap = t.closest('[data-toggle-pins]');
    if (photoWrap && hasPhotoPins) {
      photoWrap.classList.toggle('is-pins-open');
      return;
    }

    const v = t.closest('[data-variant]');
    if (v) {
      const idx = Number(v.dataset.variant);
      selected = variants[idx];
      $sheetRoot.querySelectorAll('[data-variant]').forEach((b) => b.classList.toggle('is-active', b === v));
      const grp = $sheetRoot.querySelector('#item-opt-group');
      const pill = $sheetRoot.querySelector('#item-opt-pill');
      const err = $sheetRoot.querySelector('#item-opt-err');
      if (grp) grp.classList.remove('is-missing');
      if (pill) pill.textContent = 'Selected ✓';
      if (err) err.hidden = true;
      return syncSheetPrice();
    }

    const q = t.closest('[data-q]');
    if (q) {
      qty = Math.max(1, Math.min(50, qty + Number(q.dataset.q)));
      return syncSheetPrice();
    }

    if (t.closest('[data-add]')) {
      if (requiresChoice && !selected) {
        const grp = $sheetRoot.querySelector('#item-opt-group');
        const err = $sheetRoot.querySelector('#item-opt-err');
        if (grp) {
          grp.classList.remove('is-missing');
          void grp.offsetWidth;
          grp.classList.add('is-missing');
          if (typeof grp.scrollIntoView === 'function') grp.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        if (err) err.hidden = false;
        return;
      }
      const label = selected ? selected.label : '';
      cart.add({
        key: cartKeyFor(it.id, label),
        name: label ? `${it.name} (${label})` : it.name,
        cents: selected ? selected.cents : it.cents,
        qty
      });
      closeSheet();
    }
  };
}

function launchCheckout() {
  const f = state.fulfillment;
  openCheckout({
    root: $sheetRoot,
    squareConfig: state.squareConfig,
    initialPromoCode: state.promoCode || '',
    fulfillment: {
      mode: f.mode,
      address: { ...f.address },
      quote: f.quote ? { ...f.quote } : null
    },
    onChangeFulfillment: () => {
      if (!isDesktop()) go('cart');
      else renderDesktopCart();
    },
    onSuccess: () => {
      state.fulfillment.quote = null;
      renderDesktopCart();
      go('orders');
    }
  });
}

/* ── Session-Only Top PWA Install Banner ──────────────────────── */
function renderPwaBanner() {
  if (!$pwaBanner || isNativeApp() || isStandalonePwa() || isDesktop()) return;
  try { if (sessionStorage.getItem('kbbq.pwa.dismissed.session') === '1') return; } catch (e) {}

  if (state.deferredInstallPrompt) {
    $pwaBanner.hidden = false;
    $pwaBanner.innerHTML = `<div class="pwa-banner-inner">
      <img class="pwa-banner-icon" src="./assets/icons/icon-192.png" alt="Korean BBQ" />
      <div class="pwa-banner-copy">
        <strong>Install Korean BBQ App</strong>
        Faster ordering & one-tap reorder from your home screen.
      </div>
      <div class="pwa-banner-actions">
        <button type="button" class="btn btn-primary btn-sm" data-pwa-install>Install</button>
        <button type="button" class="pwa-dismiss" data-pwa-dismiss aria-label="Dismiss">×</button>
      </div>
    </div>`;
  } else if (isIosSafari()) {
    $pwaBanner.hidden = false;
    $pwaBanner.innerHTML = `<div class="pwa-banner-inner">
      <img class="pwa-banner-icon" src="./assets/icons/icon-192.png" alt="Korean BBQ" />
      <div class="pwa-banner-copy">
        <strong>Add Korean BBQ to Home Screen</strong>
        Tap <strong>Share (⎋)</strong> → <strong>Add to Home Screen</strong>.
      </div>
      <div class="pwa-banner-actions">
        <button type="button" class="pwa-dismiss" data-pwa-dismiss aria-label="Dismiss">×</button>
      </div>
    </div>`;
  }
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.deferredInstallPrompt = e;
  renderPwaBanner();
});

window.addEventListener('appinstalled', () => {
  state.deferredInstallPrompt = null;
  if ($pwaBanner) $pwaBanner.hidden = true;
  render();
});

if ($pwaBanner) {
  $pwaBanner.addEventListener('click', async (e) => {
    if (e.target.closest('[data-pwa-dismiss]')) {
      $pwaBanner.hidden = true;
      try { sessionStorage.setItem('kbbq.pwa.dismissed.session', '1'); } catch (err) {}
      return;
    }
    if (e.target.closest('[data-pwa-install]')) {
      await openInstallExperience();
    }
  });
}

/* ── Global Events ────────────────────────────────────────────── */
function handleActionClick(e) {
  const t = e.target;

  if (t.closest('[data-promo-banner]')) {
    const p = APP_CONFIG.promo;
    if (p && p.code) {
      state.promoCode = state.promoCode === p.code ? '' : p.code;
      if (state.promoCode && navigator.clipboard) {
        navigator.clipboard.writeText(state.promoCode).catch(() => {});
      }
      syncPromoStripInPlace();
    }
    return;
  }
  if (t.closest('[data-open-hours]')) return openHoursModal();
  if (t.closest('[data-open-qr]')) return openQrModal();
  if (t.closest('[data-open-install]')) return openInstallExperience();
  if (t.closest('[data-open-delivery-details]')) return openDeliveryDetailsSheet();

  if (t.closest('[data-toggle-cat-menu]')) {
    e.stopPropagation();
    return setDropdownOpenInPlace(!state.catDropdownOpen);
  }

  const selCat = t.closest('[data-select-cat]');
  if (selCat) {
    e.stopPropagation();
    return selectCategoryById(selCat.dataset.selectCat, true);
  }

  const stepCat = t.closest('[data-step-cat]');
  if (stepCat) {
    const delta = Number(stepCat.dataset.stepCat);
    const curIdx = MENU_CATEGORIES.findIndex((c) => c.id === state.activeCategory);
    const nextIdx = Math.max(0, Math.min(MENU_CATEGORIES.length - 1, curIdx + delta));
    if (nextIdx !== curIdx) selectCategoryById(MENU_CATEGORIES[nextIdx].id, true);
    return;
  }

  if (state.catDropdownOpen && !t.closest('.cat-dropdown-row')) {
    setDropdownOpenInPlace(false);
  }

  const inc = t.closest('[data-inc]');
  if (inc) { e.stopPropagation(); return cart.setQty(inc.dataset.inc, +1, true); }

  const dec = t.closest('[data-dec]');
  if (dec) { e.stopPropagation(); return cart.setQty(dec.dataset.dec, -1, true); }

  const quickAdd = t.closest('[data-quick-add]');
  if (quickAdd) {
    e.stopPropagation();
    const it = findMenuItem(quickAdd.dataset.quickAdd);
    if (!it) return;
    if (hasRequiredVariants(it)) return openItemSheet(it.id);
    cart.add({ key: it.id, name: it.name, cents: it.cents, qty: 1 });
    return;
  }

  if (t.closest('[data-stop-card]')) return;

  if (t.closest('[data-clear-tray]')) {
    if (confirm('Clear all items from your tray?')) {
      state.fulfillment.quote = null;
      cart.clear();
    }
    return;
  }

  const trayModeBtn = t.closest('[data-tray-mode]');
  if (trayModeBtn) {
    const deliveryEnabled = !(state.squareConfig && state.squareConfig.deliveryEnabled === false);
    const next = (deliveryEnabled && trayModeBtn.dataset.trayMode === 'DELIVERY') ? 'DELIVERY' : 'PICKUP';
    state.fulfillment.mode = next;
    refreshTrayPanels();
    if (next === 'DELIVERY' && !state.fulfillment.quote && isTrayAddressComplete()) {
      fetchTrayDeliveryQuote();
    }
    return;
  }

  const trayAcItem = t.closest('[data-tray-ac-idx]');
  if (trayAcItem) return pickTraySuggestion(Number(trayAcItem.dataset.trayAcIdx));

  if (t.closest('[data-tray-change-addr]')) {
    return openDeliveryDetailsSheet();
  }

  if (t.closest('[data-tray-toggle-manual]')) {
    state.fulfillment.showManualAddress = !state.fulfillment.showManualAddress;
    refreshTrayPanels();
    if (state.fulfillment.showManualAddress) scheduleTrayAutoQuote();
    return;
  }

  const trayPopBtn = t.closest('[data-tray-toggle-pop]');
  if (trayPopBtn) {
    const which = trayPopBtn.dataset.trayTogglePop;
    if (which === 'tax') state.trayTaxPopOpen = !state.trayTaxPopOpen;
    else if (which === 'fee') state.trayFeePopOpen = !state.trayFeePopOpen;
    refreshTrayPanels();
    return;
  }

  if (t.closest('[data-tray-direct-pricing]')) {
    const fc = normalizeFeeConfig(state.squareConfig && (state.squareConfig.feeConfig || state.squareConfig.feePlan));
    openDirectPricingModal($sheetRoot, { feeConfig: fc, deliveryEnabled: fc.deliveryEnabled });
    return;
  }

  if (t.closest('[data-add-sides-drinks]')) {
    return go('menu', { category: 'SIDE' });
  }

  if (t.closest('[data-switch-pickup]')) {
    state.fulfillment.mode = 'PICKUP';
    refreshTrayPanels();
    return;
  }

  const goBtn = t.closest('[data-go]');
  if (goBtn) return go(goBtn.dataset.go, { category: goBtn.dataset.jumpCat || '' });

  const item = t.closest('[data-item]');
  if (item) return openItemSheet(item.dataset.item);

  if (t.closest('[data-checkout]')) return launchCheckout();

  const reorderBtn = t.closest('[data-reorder]');
  if (reorderBtn) return handleReorder(Number(reorderBtn.dataset.reorder));

  const receiptBtn = t.closest('[data-view-receipt]');
  if (receiptBtn) {
    const orders = loadOrders();
    const ord = orders[Number(receiptBtn.dataset.viewReceipt)];
    const fc = normalizeFeeConfig(state.squareConfig && (state.squareConfig.feeConfig || state.squareConfig.feePlan));
    if (ord) openReceiptModal($sheetRoot, ord, { feeConfig: fc });
  }
}

function handleTrayInput(e) {
  const t = e.target;
  const f = state.fulfillment;
  if (t.id === 'tray-street') {
    f.address.street = t.value.trim();
    f.address.verified = false;
    f.address.lat = null;
    f.address.lng = null;
    f.quote = null;
    f.quoteError = '';
    f.addressWarning = '';
    if (trayAcTimer) clearTimeout(trayAcTimer);
    trayAcTimer = setTimeout(() => requestTraySuggestions(t.value), 200);
    if (f.showManualAddress) scheduleTrayAutoQuote();
  } else if (t.id === 'tray-city' || t.id === 'tray-state' || t.id === 'tray-zip') {
    if (t.id === 'tray-city') f.address.city = t.value.trim();
    if (t.id === 'tray-state') f.address.state = t.value.trim().toUpperCase().slice(0, 2);
    if (t.id === 'tray-zip') f.address.zip = t.value.replace(/\D/g, '').slice(0, 5);
    f.quote = null;
    f.quoteError = '';
    f.addressWarning = '';
    scheduleTrayAutoQuote();
  }
}

document.querySelector('.tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (b) go(b.dataset.tab);
});

document.querySelector('.topbar').addEventListener('click', (e) => {
  if (e.target.closest('[data-open-hours]')) return openHoursModal();
  const tabBtn = e.target.closest('[data-tab]');
  if (tabBtn) return go(tabBtn.dataset.tab);
  const goBtn = e.target.closest('[data-go]');
  if (goBtn) return go(goBtn.dataset.go);
});

$view.addEventListener('click', handleActionClick);
$view.addEventListener('input', handleTrayInput);
if ($desktopCart) {
  $desktopCart.addEventListener('click', handleActionClick);
  $desktopCart.addEventListener('input', handleTrayInput);
}

// Surgical cart update: NEVER re-renders the entire menu page (zero flicker!)
onCartChange(() => {
  const n = cartCount();
  $badge.hidden = n === 0;
  $badge.textContent = String(n);
  if (n === 0) state.fulfillment.quote = null;
  renderDesktopCart();
  if (state.tab === 'menu') {
    syncMenuCardActionsInPlace();
    syncPromoStripInPlace();
  } else if (state.tab === 'cart' && !isDesktop()) {
    const y = window.scrollY;
    $view.innerHTML = viewCart();
    window.scrollTo({ top: y });
  }
  if (n > 0 && state.fulfillment.mode === 'DELIVERY' && !state.fulfillment.quote && isTrayAddressComplete()) {
    fetchTrayDeliveryQuote();
  }
});

window.addEventListener('resize', () => {
  if (state.tab === 'cart' && isDesktop()) render();
});

/* ── Boot ─────────────────────────────────────────────────────── */
async function loadSquareConfig() {
  try {
    const res = await fetch(apiUrl('/api/square-config'), { cache: 'no-store' });
    state.squareConfig = await res.json();
    if (state.squareConfig && state.squareConfig.deliveryEnabled === false) {
      state.fulfillment.mode = 'PICKUP';
    }
    refreshTrayPanels();
  } catch (e) {
    state.squareConfig = null;
  }
}

renderOpenStatus();
setInterval(renderOpenStatus, 60 * 1000);
render();
onCartChange.emit();
renderPwaBanner();
loadSquareConfig();

if ('serviceWorker' in navigator && !isNativeApp() && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  let reloadingForSwUpdate = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadingForSwUpdate) return;
    reloadingForSwUpdate = true;
    window.location.reload();
  });

  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        reg.update().catch(() => {});
      }
    });
  }).catch(() => {});
}
