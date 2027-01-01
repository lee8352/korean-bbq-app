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
assert(body.taxConfig && body.taxConfig.stateSalesTaxRate === 0.06 && body.taxConfig.localHospitalityTaxRate === 0.02, 'SC split tax defaults');
assert(body.feeConfig && body.feeConfig.deliveryFeeType === 'percent_capped' && body.feeConfig.deliveryFeeCapCents === 699 && body.feeConfig.absorbPlatformCardFeeRate === 0, 'Korean BBQ percent_capped ($6.99) defaults');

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

// Exact-cent SC split-tax & guest Online Service Fee unit tests
const { getFeeConfig, getTaxConfig, computeOrderPricing, checkDeliveryMinOrder } = await import('../functions/api/_fee-config.js');
const { computeOrderPricing: clientCompute } = await import('../public/js/util.js');

const flatEnv = {
  FEE_PLAN_MODE: 'starter_guest_fee',
  DELIVERY_ENABLED: 'true',
  DELIVERY_MIN_ORDER_CENTS: '2500',
  DELIVERY_FEE_TYPE: 'flat',
  DELIVERY_FEE_FLAT_CENTS: '299',
  PICKUP_FEE_FLAT_CENTS: '99',
  ABSORB_PLATFORM_CARD_FEE_RATE: '0',
  STATE_SALES_TAX_RATE: '0.06',
  LOCAL_HOSPITALITY_TAX_RATE: '0.02',
  TAX_DELIVERY_FEE: 'true',
  TAX_ONLINE_SERVICE_FEE: 'true',
  SQUARE_USE_APP_FEE: 'false'
};
const flatFeeCfg = getFeeConfig(flatEnv);
const splitTaxCfg = getTaxConfig(flatEnv);

// $38.00 delivery, $0 promo, $5.99 courier fee, $5.70 tip, flat $2.99 service fee
const pDel = computeOrderPricing({
  subtotalCents: 3800,
  promoDiscountCents: 0,
  deliveryFeeCents: 599,
  tipCents: 570,
  orderType: 'DELIVERY',
  feeConfig: flatFeeCfg,
  taxConfig: splitTaxCfg
});
assert(pDel.discountedFoodCents === 3800, 'net food = $38.00');
assert(pDel.guestServiceFeeCents === 299, 'flat delivery service fee = $2.99');
assert(pDel.platformAppFeeCents === 299 && pDel.absorbedCardFeeCents === 0, 'ABSORB=0 -> 100% platform app fee');
assert(pDel.stateTaxableBaseCents === 3800 + 599 + 299, 'state taxable base = $46.98');
assert(pDel.scStateTaxCents === Math.round(4698 * 0.06), 'SC state tax 6% = $2.82');
assert(pDel.localHospitalityTaxCents === Math.round(3800 * 0.02), 'local hospitality 2% food-only = $0.76');
assert(pDel.taxCents === pDel.scStateTaxCents + pDel.localHospitalityTaxCents, 'tax sum = $3.58');
assert(pDel.totalCents === 3800 + pDel.taxCents + 599 + 299 + 570, 'total matches exact cents');

// Verify frontend util.js matches backend _fee-config.js identically
const pClient = clientCompute({
  subtotalCents: 3800,
  promoDiscountCents: 0,
  deliveryFeeCents: 599,
  tipCents: 570,
  orderType: 'DELIVERY',
  feeConfig: flatFeeCfg,
  taxConfig: splitTaxCfg
});
assert(JSON.stringify(pClient.totalCents) === JSON.stringify(pDel.totalCents) && pClient.taxCents === pDel.taxCents, 'frontend/backend math identical');

// Pickup $15.00 -> $0.99 flat fee
const pPick = computeOrderPricing({
  subtotalCents: 1500,
  promoDiscountCents: 0,
  deliveryFeeCents: 0,
  tipCents: 200,
  orderType: 'PICKUP',
  feeConfig: flatFeeCfg,
  taxConfig: splitTaxCfg
});
assert(pPick.guestServiceFeeCents === 99 && pPick.platformAppFeeCents === 99, 'pickup flat $0.99');
assert(pPick.stateTaxableBaseCents === 1599, 'pickup state base = food + $0.99');
assert(pPick.localHospitalityTaxCents === 30, 'pickup hospitality = 2% of $15.00 = $0.30');

// Independent fee tax toggles
const pNoFeeTax = computeOrderPricing({
  subtotalCents: 3800,
  promoDiscountCents: 0,
  deliveryFeeCents: 599,
  tipCents: 570,
  orderType: 'DELIVERY',
  feeConfig: flatFeeCfg,
  taxConfig: getTaxConfig({ ...flatEnv, TAX_DELIVERY_FEE: 'false', TAX_ONLINE_SERVICE_FEE: 'false' })
});
assert(pNoFeeTax.stateTaxableBaseCents === 3800 && pNoFeeTax.scStateTaxCents === 228, 'fee tax toggles OFF -> food only');

// percent_capped mode (7% capped at $6.99)
const capCfg = getFeeConfig({ ...flatEnv, DELIVERY_FEE_TYPE: 'percent_capped', DELIVERY_FEE_RATE: '0.07', DELIVERY_FEE_CAP_CENTS: '699' });
const pCapLow = computeOrderPricing({ subtotalCents: 3500, orderType: 'DELIVERY', feeConfig: capCfg, taxConfig: splitTaxCfg });
const pCapHigh = computeOrderPricing({ subtotalCents: 15000, orderType: 'DELIVERY', feeConfig: capCfg, taxConfig: splitTaxCfg });
assert(pCapLow.guestServiceFeeCents === 245, '7% of $35.00 = $2.45');
assert(pCapHigh.guestServiceFeeCents === 699, '7% of $150.00 capped at $6.99');

// full_care_waived mode -> $0 service fee
const waivedCfg = getFeeConfig({ ...flatEnv, FEE_PLAN_MODE: 'full_care_waived' });
const pWaived = computeOrderPricing({ subtotalCents: 3800, deliveryFeeCents: 599, orderType: 'DELIVERY', feeConfig: waivedCfg, taxConfig: splitTaxCfg });
assert(pWaived.guestServiceFeeCents === 0 && pWaived.platformAppFeeCents === 0, 'full_care_waived -> $0 fee');

// $25.00 delivery minimum (after promo discount)
assert(Boolean(checkDeliveryMinOrder(flatFeeCfg, 2499)) && !checkDeliveryMinOrder(flatFeeCfg, 2500), '$25 min enforced');

// DELIVERY_ENABLED=false → 403
const disabledEnv = { ...flatEnv, DELIVERY_ENABLED: 'false' };
const resDisabledQuote = await worker.fetch(new Request('https://example.com/api/delivery-quote', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ street: '100 N Main St', city: 'Greenville', state: 'SC', zip: '29601', subtotalCents: 3700 })
}), disabledEnv, {});
const bodyDisabledQuote = await resDisabledQuote.json();
assert(resDisabledQuote.status === 403 && bodyDisabledQuote.deliveryDisabled === true, 'delivery-quote → 403 when disabled');

// Below-minimum quote → 400 DELIVERY_MINIMUM_NOT_MET
const resMinQuote = await worker.fetch(new Request('https://example.com/api/delivery-quote', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ street: '100 N Main St', city: 'Greenville', state: 'SC', zip: '29601', subtotalCents: 2000 })
}), flatEnv, {});
const bodyMinQuote = await resMinQuote.json();
assert(resMinQuote.status === 400 && bodyMinQuote.code === 'DELIVERY_MINIMUM_NOT_MET', 'delivery-quote → 400 DELIVERY_MINIMUM_NOT_MET');

console.log('✓ worker routing, SC split-tax & fee config OK');
