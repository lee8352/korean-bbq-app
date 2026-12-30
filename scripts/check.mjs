// Offline smoke test: syntax + catalog pricing + image integrity + worker routing/CORS/delivery-quote (no network, no secrets).
import { readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const roots = ['worker.js', 'functions/api', 'public/js', 'public/data', 'public/sw.js', 'scripts'];
const files = [];
for (const r of roots) {
  if (r.endsWith('.js') || r.endsWith('.mjs')) files.push(r);
  else for (const f of readdirSync(r)) if (/\.m?js$/.test(f)) files.push(join(r, f));
}
for (const f of files) execFileSync(process.execPath, ['--check', f], { stdio: 'inherit' });
console.log(`✓ syntax OK (${files.length} files)`);

const assert = (cond, msg) => { if (!cond) { console.error('✗', msg); process.exit(1); } };

const { MENU_ITEMS, MENU_CATEGORIES } = await import('../public/data/menu.js');
const ids = new Set();
let imageCount = 0;
for (const it of MENU_ITEMS) {
  assert(!ids.has(it.id), `duplicate id ${it.id}`);
  ids.add(it.id);
  assert(MENU_CATEGORIES.some((c) => c.id === it.category), `bad category ${it.id}`);
  assert(Number.isInteger(it.cents) && it.cents > 0, `bad price ${it.id}`);
  if (it.image) {
    const cleanRel = it.image.replace(/^\.?\//, '');
    assert(existsSync(join('public', cleanRel)), `missing menu image ${it.image} for ${it.id}`);
    imageCount++;
  }
}
console.log(`✓ menu OK (${MENU_ITEMS.length} items, ${imageCount} linked images)`);

const { resolveCatalogItem } = await import('../functions/api/_menu-catalog.js');
const r1 = resolveCatalogItem({ key: 'bbq-bulgogi', name: 'x', cents: 1 });
assert(r1.entry && r1.entry.cents === 1695, 'server must ignore client price');
assert(resolveCatalogItem({ key: 'soup-soon-tofu__Seafood · Spicy (4–5)' }).entry.cents === 1350, 'choice pricing');
assert(resolveCatalogItem({ key: 'soup-gamja-jeongol__For 2 Orders' }).entry.cents === 3790, 'option pricing');
assert(resolveCatalogItem({ key: 'soup-gamja-jeongol' }).error, 'required priced option enforced');
assert(resolveCatalogItem({ key: 'soup-soon-tofu__Nuclear' }).error, 'invalid choice rejected');
assert(resolveCatalogItem({ key: 'nope' }).error, 'unknown item rejected');
console.log('✓ server pricing OK');

const worker = (await import('../worker.js')).default;
const env = {};
const call = (path, init) => worker.fetch(new Request(`https://example.com${path}`, init), env, {});
let res = await call('/api/square-config');
let body = await res.json();
assert(res.status === 200 && body.ok && body.configured === false && body.env === 'sandbox', 'square-config defaults to sandbox');
assert(body.deliveryProvider === 'simulated' && body.deliveryPrepMinutes === 20, 'delivery defaults to simulation + 20m prep');
assert(body.deliveryServiceFeeRate === 0.029, '2.9% delivery service fee default');

res = await call('/api/delivery-quote', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ street: '100 N Main St', city: 'Greenville', state: 'SC', zip: '29601', subtotalCents: 3700 })
});
body = await res.json();
assert(res.status === 200 && body.ok && body.simulated === true && body.prepMinutes === 20 && body.quoteToken, 'delivery-quote simulation OK');

res = await call('/api/square-config', { headers: { Origin: 'capacitor://localhost' } });
assert(res.headers.get('access-control-allow-origin') === 'capacitor://localhost', 'CORS for Capacitor');
res = await call('/api/square-config', { headers: { Origin: 'https://evil.example' } });
assert(!res.headers.get('access-control-allow-origin'), 'no CORS for random origins');
res = await call('/api/pickup-checkout', { method: 'OPTIONS', headers: { Origin: 'capacitor://localhost' } });
assert(res.status === 204, 'preflight');
res = await call('/api/pickup-checkout');
assert(res.status === 405, 'GET checkout → 405');
res = await call('/api/delivery-checkout');
assert(res.status === 405, 'GET delivery-checkout → 405');
res = await call('/api/delivery/create');
assert(res.status === 405, 'GET delivery/create → 405');
res = await call('/api/maps/static?address=100+N+Main+St+Greenville+SC');
assert(res.status === 503, 'maps/static without key → 503 JSON');
res = await call('/api/nope');
assert(res.status === 404, 'unknown api → 404');
res = await call('/.well-known/apple-developer-merchantid-domain-association');
assert(res.status === 404, 'apple pay association empty → 404');

// starter_guest_fee & DELIVERY_ENABLED=false checks
const { getFeePlan, computeStarterServiceFeeCents, checkDeliveryMinOrder } = await import('../functions/api/_fee-plan.js');
const starterEnv = {
  FEE_PLAN_MODE: 'starter_guest_fee',
  DELIVERY_ENABLED: 'false',
  DELIVERY_MIN_ORDER_CENTS: '2500',
  DELIVERY_FEE_TYPE: 'percent_capped',
  DELIVERY_FEE_RATE: '0.07',
  DELIVERY_FEE_CAP_CENTS: '499',
  PICKUP_FEE_FLAT_CENTS: '99',
  ABSORB_PLATFORM_CARD_FEE_RATE: '0.029'
};
const plan = getFeePlan(starterEnv);
assert(plan.mode === 'starter_guest_fee' && plan.deliveryEnabled === false, 'starter plan parsed');
assert(computeStarterServiceFeeCents(plan, { orderType: 'PICKUP', subtotalCents: 1500 }) === 99, 'pickup flat $0.99');
assert(computeStarterServiceFeeCents(plan, { orderType: 'DELIVERY', subtotalCents: 3500 }) === 245, 'delivery 7% of $35 = $2.45');
assert(computeStarterServiceFeeCents(plan, { orderType: 'DELIVERY', subtotalCents: 10000 }) === 499, 'delivery 7% capped at $4.99');
assert(Boolean(checkDeliveryMinOrder(plan, 2499)) && !checkDeliveryMinOrder(plan, 2500), 'delivery $25 min enforced');

const resStarterCfg = await worker.fetch(new Request('https://example.com/api/square-config'), starterEnv, {});
const bodyStarterCfg = await resStarterCfg.json();
assert(resStarterCfg.status === 200 && bodyStarterCfg.deliveryEnabled === false && bodyStarterCfg.feePlan.mode === 'starter_guest_fee', 'square-config exposes starter fee plan');
const resDisabledQuote = await worker.fetch(new Request('https://example.com/api/delivery-quote', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ street: '100 N Main St', city: 'Greenville', state: 'SC', zip: '29601', subtotalCents: 3700 })
}), starterEnv, {});
const bodyDisabledQuote = await resDisabledQuote.json();
assert(resDisabledQuote.status === 403 && bodyDisabledQuote.deliveryDisabled === true, 'delivery-quote → 403 when disabled');
const resDisabledCo = await worker.fetch(new Request('https://example.com/api/delivery-checkout', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ orderType: 'DELIVERY', sourceId: 'x', customerName: 'Test', customerPhone: '8645551234', items: [] })
}), { ...starterEnv, SQUARE_ACCESS_TOKEN: 'test', SQUARE_LOCATION_ID: 'loc' }, {});
assert(resDisabledCo.status === 403, 'delivery-checkout → 403 when disabled');
console.log('✓ worker routing, delivery quote & starter_guest_fee OK');
