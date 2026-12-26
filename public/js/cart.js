/**
 * Client state store (localStorage-persisted):
 * - Cart lines (`kbbq.cart.v1`) matching server catalog key format (`${id}` or `${id}__${optionLabel}`)
 * - Customer profile auto-fill (`kbbq.customer.v1`) for repeat orders without sign-up
 * - Order history (`kbbq.orders.v1`) for Orders tab, live tracking links & 1-click reorder
 */
const CART_KEY = 'kbbq.cart.v1';
const CUSTOMER_KEY = 'kbbq.customer.v1';
const ORDERS_KEY = 'kbbq.orders.v1';
const listeners = new Set();

function loadCart() {
  try {
    const raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((l) => l && l.key && Number(l.qty) > 0) : [];
  } catch (e) {
    return [];
  }
}

export const cart = {
  lines: loadCart(),
  add(line) {
    const existing = this.lines.find((l) => l.key === line.key);
    if (existing) existing.qty = Math.min(50, existing.qty + line.qty);
    else this.lines.push({ ...line });
    persistCart();
  },
  setQty(key, value, relative = false) {
    const l = this.lines.find((x) => x.key === key);
    if (!l) return;
    l.qty = relative ? l.qty + value : value;
    if (l.qty <= 0) this.lines = this.lines.filter((x) => x.key !== key);
    persistCart();
  },
  replaceAll(newLines) {
    this.lines = (Array.isArray(newLines) ? newLines : [])
      .filter((l) => l && l.key && Number(l.qty) > 0 && Number(l.cents) > 0)
      .map((l) => ({
        key: String(l.key),
        name: String(l.name || l.key),
        cents: Math.round(Number(l.cents)),
        qty: Math.max(1, Math.min(50, Math.round(Number(l.qty))))
      }));
    persistCart();
  },
  clear() {
    this.lines = [];
    persistCart();
  },
  toPayload() {
    return this.lines.map((l) => ({ key: l.key, name: l.name, qty: l.qty }));
  }
};

function persistCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart.lines)); } catch (e) {}
  onCartChange.emit();
}

export function onCartChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
onCartChange.emit = () => listeners.forEach((fn) => { try { fn(); } catch (e) {} });

export const cartCount = () => cart.lines.reduce((n, l) => n + l.qty, 0);
export const cartSubtotalCents = () => cart.lines.reduce((s, l) => s + l.cents * l.qty, 0);
export const cartKeyFor = (id, optionLabel) => (optionLabel ? `${id}__${optionLabel}` : id);

export function loadCustomerProfile() {
  try {
    const raw = JSON.parse(localStorage.getItem(CUSTOMER_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (e) {
    return {};
  }
}

export function saveCustomerProfile(partial) {
  const prev = loadCustomerProfile();
  const next = {
    ...prev,
    ...partial,
    address: partial && partial.address ? { ...(prev.address || {}), ...partial.address } : prev.address
  };
  try { localStorage.setItem(CUSTOMER_KEY, JSON.stringify(next)); } catch (e) {}
  return next;
}

export function loadOrders() {
  try {
    const raw = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch (e) {
    return [];
  }
}

export function saveOrderRecord(record) {
  const orders = loadOrders();
  orders.unshift(record);
  try { localStorage.setItem(ORDERS_KEY, JSON.stringify(orders.slice(0, 30))); } catch (e) {}
  return orders;
}

export function composeDropoffNotes(details = {}, extraNote = '') {
  const addressType = String(details.addressType || 'House').trim();
  const dropoffMethod = details.dropoffMethod === 'Hand to me' ? 'Hand to me' : 'Leave at door';
  const gateCode = String(details.gateCode || '').trim();
  const instr = String(details.deliveryInstructions || '').trim();
  const extra = String(extraNote || '').trim();
  const parts = [`Type: ${addressType}`, dropoffMethod];
  if (gateCode) parts.push(`Gate code: ${gateCode}`);
  if (instr) parts.push(instr);
  if (extra && extra !== instr) parts.push(extra);
  return parts.join(' · ').slice(0, 300);
}

export function persistDeliveryDetailsKeys(details = {}) {
  try {
    localStorage.setItem('addressType', String(details.addressType || 'House'));
    localStorage.setItem('gateCode', String(details.gateCode || ''));
    localStorage.setItem('dropoffMethod', details.dropoffMethod === 'Hand to me' ? 'Hand to me' : 'Leave at door');
    localStorage.setItem('deliveryInstructions', String(details.deliveryInstructions || ''));
    localStorage.setItem('deliveryLat', Number.isFinite(details.lat) ? String(details.lat) : '');
    localStorage.setItem('deliveryLng', Number.isFinite(details.lng) ? String(details.lng) : '');
    if (details.deliveryPhotoDataUrl) {
      localStorage.setItem('deliveryPhotoDataUrl', String(details.deliveryPhotoDataUrl));
    } else {
      localStorage.removeItem('deliveryPhotoDataUrl');
    }
  } catch (e) {}
}

export function loadDeliveryDetailsKeys() {
  const read = (k) => {
    try { return localStorage.getItem(k); } catch (e) { return null; }
  };
  const latRaw = read('deliveryLat');
  const lngRaw = read('deliveryLng');
  const lat = latRaw !== null && latRaw !== '' ? Number(latRaw) : NaN;
  const lng = lngRaw !== null && lngRaw !== '' ? Number(lngRaw) : NaN;
  return {
    addressType: read('addressType') || '',
    gateCode: read('gateCode') || '',
    dropoffMethod: read('dropoffMethod') === 'Hand to me' ? 'Hand to me' : 'Leave at door',
    deliveryInstructions: read('deliveryInstructions') || '',
    deliveryLat: Number.isFinite(lat) ? lat : null,
    deliveryLng: Number.isFinite(lng) ? lng : null,
    deliveryPhotoDataUrl: read('deliveryPhotoDataUrl') || ''
  };
}
