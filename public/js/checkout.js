/**
 * Clean Checkout Sheet (Fulfillment & verified delivery address are already selected in Tray)
 * - Order Summary + 1-line Fulfillment Summary (with Change link back to Tray)
 * - Directly visible Apt/Suite, Note, Promo Code, and optional SMS & Email promo opt-in checkbox
 * - Concise fee labels: Tax, Delivery fee, Delivery service fee
 * - Courier label unified as "Direct Courier" (never exposes Uber Direct / DoorDash Drive names)
 * - Square Card + graceful Apple Pay / Google Pay fallback + Track Live Delivery CTA
 */
import { apiUrl, APP_CONFIG } from './config.js';
import {
  cart,
  cartCount,
  cartSubtotalCents,
  composeDropoffNotes,
  loadCustomerProfile,
  saveCustomerProfile,
  saveOrderRecord
} from './cart.js';
import {
  esc,
  money,
  computeOrderPricing,
  normalizeFeeConfig,
  normalizeTaxConfig,
  formatOnlineServiceFeeLabel
} from './util.js';

const SDK_URL = {
  sandbox: 'https://sandbox.web.squarecdn.com/v1/square.js',
  production: 'https://web.squarecdn.com/v1/square.js'
};
const TIP_PRESETS = [0, 0.1, 0.15, 0.2];

export const TAX_POPOVER_TEXT = 'Estimated tax based on applicable state and local rates. Final tax appears on your receipt.';
export const SERVICE_FEE_POPOVER_TEXT = 'This fee is set by our online ordering partner to help ensure quality service and keep in-store menu prices. It is not a gratuity.';
export const CHECKOUT_FOOTNOTE_TAX = 'Tax shown at checkout is an estimate based on applicable state and local rates; final tax appears on your order receipt.';
export const CHECKOUT_FOOTNOTE_FEES = 'Delivery and online service fees cover courier dispatch and platform operations and do not constitute gratuities. Driver tips go 100% to your courier.';

export function formatProviderName(provider) {
  if (provider === 'simulated') return 'Direct Courier (Demo)';
  return 'Direct Courier';
}

export function openDirectPricingModal(root, { feeConfig, deliveryEnabled = true, onClose } = {}) {
  if (!root) return;
  const fc = normalizeFeeConfig(feeConfig);
  const showDelivery = deliveryEnabled !== false && fc.deliveryEnabled !== false;
  const pickupFeeLabel = money(fc.pickupFeeFlatCents);
  const deliveryFeeLabel = fc.deliveryFeeType === 'percent_capped'
    ? `Capped at ${money(fc.deliveryFeeCapCents)}`
    : `${money(fc.deliveryFeeFlatCents)} flat`;

  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.setAttribute('data-dp-close', '');
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Direct Ordering Pricing">
    <button type="button" class="sheet-close" data-dp-close aria-label="Close">×</button>
    <h2 style="margin:0 0 6px;font-size:19px">Direct Ordering Pricing</h2>
    <p style="margin:0 0 12px;font-size:13px;color:var(--ink-soft);line-height:1.45">
      When you order directly from ${esc(APP_CONFIG.store.name)}, you always get our true in-store menu prices—no inflated menu markups.
    </p>
    <div class="dp-compare-grid">
      <div class="dp-compare-card is-highlight">
        <strong>Order Direct (This App)</strong>
        <div class="dp-compare-row"><span>Menu prices</span><span><strong>In-store prices</strong></span></div>
        <div class="dp-compare-row"><span>Pickup online service fee</span><span><strong>${esc(pickupFeeLabel)} flat</strong></span></div>
        ${showDelivery ? `<div class="dp-compare-row"><span>Delivery online service fee</span><span><strong>${esc(deliveryFeeLabel)}</strong></span></div>` : ''}
        ${showDelivery ? `<div class="dp-compare-row"><span>Courier delivery fee</span><span><strong>Live pass-through rate</strong></span></div>` : ''}
        <div class="dp-compare-row"><span>Tips</span><span><strong>100% to staff / courier</strong></span></div>
      </div>
      <div class="dp-compare-card">
        <strong>Typical Third-Party Marketplace</strong>
        <div class="dp-compare-row"><span>Menu prices</span><span>Often marked up</span></div>
        <div class="dp-compare-row"><span>Service fee</span><span>Uncapped percentage</span></div>
        ${showDelivery ? `<div class="dp-compare-row"><span>Extra delivery fees</span><span>Variable markups</span></div>` : ''}
      </div>
    </div>
    <p class="dp-compare-note">
      Online service fees support ordering technology and customer care so local restaurants can keep in-store pricing.
    </p>
    <button type="button" class="btn btn-primary btn-block" data-dp-close style="margin-top:14px">Got it</button>
  </div>`;

  const close = () => {
    wrap.remove();
    if (onClose) onClose();
  };
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-dp-close]')) {
      close();
    }
  });
  root.appendChild(wrap);
}

export function openReceiptModal(root, order, { onClose, feeConfig } = {}) {
  if (!root || !order) return;
  const s = APP_CONFIG.store;
  const isDel = order.orderType === 'DELIVERY';
  const isProd = order.env === 'production';
  const del = order.delivery || null;
  const createdStr = order.createdAt ? new Date(order.createdAt).toLocaleString() : new Date().toLocaleString();
  const items = Array.isArray(order.items) ? order.items : [];

  const itemRows = items.map((i) => {
    const lineCents = Number.isFinite(Number(i.lineCents))
      ? Number(i.lineCents)
      : (Number.isFinite(Number(i.unitCents)) ? Number(i.unitCents) * (Number(i.qty) || 1) : null);
    return `<div class="receipt-row">
      <span>${esc(i.qty)}× ${esc(i.name)}</span>
      <span>${lineCents !== null ? money(lineCents) : ''}</span>
    </div>`;
  }).join('');

  const hasExplicitBreakdown = order.subtotalCents !== undefined && order.subtotalCents !== null && Number.isFinite(Number(order.subtotalCents));
  const itemsSubtotal = items.reduce((sum, i) => {
    const line = Number.isFinite(Number(i.lineCents))
      ? Number(i.lineCents)
      : (Number.isFinite(Number(i.unitCents)) ? Number(i.unitCents) * (Number(i.qty) || 1) : 0);
    return sum + line;
  }, 0);

  const subtotalCents = hasExplicitBreakdown ? Number(order.subtotalCents) : itemsSubtotal;
  const discountCents = Number.isFinite(Number(order.discountCents)) ? Number(order.discountCents) : 0;
  const taxable = Math.max(0, subtotalCents - discountCents);
  const taxCents = (order.taxCents !== undefined && order.taxCents !== null && Number.isFinite(Number(order.taxCents)))
    ? Number(order.taxCents)
    : Math.round(taxable * 0.08);
  const deliveryFeeCents = (order.deliveryFeeCents !== undefined && order.deliveryFeeCents !== null && Number.isFinite(Number(order.deliveryFeeCents)))
    ? Number(order.deliveryFeeCents)
    : (isDel && del && Number.isFinite(Number(del.feeCents)) ? Number(del.feeCents) : 0);
  const hasExplicitSvcFee = order.guestServiceFeeCents !== undefined && order.guestServiceFeeCents !== null && Number.isFinite(Number(order.guestServiceFeeCents));
  const hasExplicitLegacySvcFee = order.serviceFeeCents !== undefined && order.serviceFeeCents !== null && Number.isFinite(Number(order.serviceFeeCents));
  const hasExplicitDelSvcFee = order.deliveryServiceFeeCents !== undefined && order.deliveryServiceFeeCents !== null && Number.isFinite(Number(order.deliveryServiceFeeCents));
  const hasExplicitTip = order.tipCents !== undefined && order.tipCents !== null && Number.isFinite(Number(order.tipCents));

  let tipCents = hasExplicitTip ? Number(order.tipCents) : 0;
  let serviceFeeCents = hasExplicitSvcFee
    ? Number(order.guestServiceFeeCents)
    : (hasExplicitLegacySvcFee
      ? Number(order.serviceFeeCents)
      : (hasExplicitDelSvcFee ? Number(order.deliveryServiceFeeCents) : 0));
  if (!hasExplicitTip && !hasExplicitSvcFee && !hasExplicitLegacySvcFee && !hasExplicitDelSvcFee && subtotalCents > 0) {
    const remainder = Math.max(0, Number(order.totalCents || 0) - taxable - taxCents - deliveryFeeCents);
    tipCents = remainder;
  }
  const fc = normalizeFeeConfig(feeConfig);
  const serviceFeeLabel = formatOnlineServiceFeeLabel(fc, isDel);
  const showBreakdown = subtotalCents > 0;

  root.innerHTML = `<div class="sheet-backdrop" data-receipt-close>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Korean BBQ Receipt">
      <button type="button" class="sheet-close" data-receipt-close aria-label="Close">×</button>
      <div class="receipt-paper">
        <div class="receipt-brand">
          <img src="./assets/icons/icon-192.png" alt="Korean BBQ" />
          <strong>Korean BBQ</strong>
          <small>${esc(s.address)} · ${esc(s.phoneDisplay)}</small>
          ${!isProd ? '<span class="receipt-sandbox-pill">SANDBOX TEST RECEIPT</span>' : ''}
        </div>

        <div class="receipt-meta">
          <div><span>Order</span><strong>#${esc(order.orderShortCode || 'KBBQ')}</strong></div>
          <div><span>Date</span><span>${esc(createdStr)}</span></div>
          <div><span>Type</span><span>${isDel ? 'Delivery (Direct Courier)' : 'Pickup'}</span></div>
          ${order.customerName ? `<div><span>Guest</span><span>${esc(order.customerName)}</span></div>` : ''}
          ${isDel && del && del.formattedAddress ? `<div><span>Drop-off</span><span style="text-align:right;max-width:65%">${esc(del.formattedAddress)}</span></div>` : ''}
          ${order.paymentId ? `<div><span>Payment ID</span><span style="font-family:monospace;font-size:11px">${esc(String(order.paymentId).slice(-12))}</span></div>` : ''}
        </div>

        <div class="receipt-items">
          ${itemRows || '<div class="receipt-row"><span>Order items</span><span></span></div>'}
        </div>

        <div class="receipt-totals">
          ${showBreakdown ? `
            <div class="receipt-row"><span>Subtotal</span><span>${money(subtotalCents)}</span></div>
            ${discountCents > 0 ? `<div class="receipt-row is-discount"><span>Promo${order.promoCode ? ` (${esc(order.promoCode)})` : ''}</span><span>−${money(discountCents)}</span></div>` : ''}
            <div class="receipt-row">
              <button type="button" class="fee-info-btn" data-toggle-popover="rc-tax-pop" aria-expanded="false" aria-controls="rc-tax-pop">
                <span>Tax</span><span class="fee-info-glyph" aria-hidden="true">ⓘ</span>
              </button>
              <span>${money(taxCents)}</span>
            </div>
            <div id="rc-tax-pop" class="tax-popover" hidden>${esc(TAX_POPOVER_TEXT)}</div>
            ${isDel ? `<div class="receipt-row"><span>Delivery fee</span><span>${money(deliveryFeeCents)}</span></div>` : ''}
            ${serviceFeeCents > 0 ? `
              <div class="receipt-row">
                <button type="button" class="fee-info-btn" data-toggle-popover="rc-fee-pop" aria-expanded="false" aria-controls="rc-fee-pop">
                  <span>${esc(serviceFeeLabel)}</span><span class="fee-info-glyph" aria-hidden="true">ⓘ</span>
                </button>
                <span>${money(serviceFeeCents)}</span>
              </div>
              <div id="rc-fee-pop" class="tax-popover" hidden>
                ${esc(SERVICE_FEE_POPOVER_TEXT)}
                <button type="button" class="tax-popover-link" data-open-direct-pricing>How we compare ⓘ</button>
              </div>
            ` : ''}
            ${tipCents > 0 ? `<div class="receipt-row"><span>${isDel ? 'Driver tip' : 'Tip'}</span><span>${money(tipCents)}</span></div>` : ''}
          ` : ''}
          <div class="receipt-row is-grand">
            <span>Total Paid</span>
            <span>${money(order.totalCents)}</span>
          </div>
          <div class="fee-footnote">
            <p>${esc(CHECKOUT_FOOTNOTE_TAX)}</p>
            <p>${esc(CHECKOUT_FOOTNOTE_FEES)}</p>
          </div>
        </div>

        <div class="receipt-foot">Thank you for ordering directly from Korean BBQ!</div>
      </div>

      <div style="display:grid;gap:8px;margin-top:12px">
        <button type="button" class="btn btn-primary btn-block" data-receipt-print>Print / Save Receipt</button>
        ${isProd && order.receiptUrl ? `<a class="btn btn-ghost btn-block" href="${esc(order.receiptUrl)}" target="_blank" rel="noopener">Official Digital Receipt ↗</a>` : ''}
        <button type="button" class="btn btn-ghost btn-block" data-receipt-close>Close</button>
      </div>
    </div></div>`;

  root.onclick = (e) => {
    const popBtn = e.target.closest('[data-toggle-popover]');
    if (popBtn) {
      const id = popBtn.dataset.togglePopover;
      const panel = root.querySelector(`#${id}`);
      if (panel) {
        const nextHidden = !panel.hidden;
        panel.hidden = nextHidden;
        popBtn.setAttribute('aria-expanded', String(!nextHidden));
      }
      return;
    }
    if (e.target.closest('[data-open-direct-pricing]')) {
      openDirectPricingModal(root, { feeConfig: fc, deliveryEnabled: fc.deliveryEnabled });
      return;
    }
    if (e.target.closest('[data-receipt-print]')) {
      window.print();
      return;
    }
    if (e.target.matches('[data-receipt-close]') || e.target.closest('[data-receipt-close]')) {
      root.innerHTML = '';
      if (onClose) onClose();
    }
  };
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Failed to load Square Web Payments SDK.'));
    document.head.appendChild(s);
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

export async function openCheckout({ root, squareConfig, initialPromoCode = '', fulfillment, onChangeFulfillment, onSuccess }) {
  const cfg = squareConfig || {};
  const subtotal = cartSubtotalCents();
  const itemCount = cartCount();
  const feeConfig = normalizeFeeConfig(cfg.feeConfig || cfg.feePlan);
  const taxConfig = normalizeTaxConfig(cfg.taxConfig);
  const minOrderCents = feeConfig.deliveryMinOrderCents;

  const saved = loadCustomerProfile();
  const ful = fulfillment || { mode: 'PICKUP', address: {}, quote: null };
  const isDelivery = ful.mode === 'DELIVERY';
  const addr = ful.address || {};
  const quote = ful.quote || null;

  const state = {
    mode: isDelivery ? 'DELIVERY' : 'PICKUP',
    tipMode: 'preset',
    tipRate: 0.15,
    customTipCents: 0,
    promo: null,
    submitting: false,
    taxPopOpen: false,
    feePopOpen: false
  };

  let payments = null;
  let card = null;
  let applePay = null;
  let googlePay = null;
  let paymentRequest = null;
  let destroyed = false;

  const cleanupPayments = () => {
    destroyed = true;
    if (card) card.destroy().catch(() => {});
    if (applePay) applePay.destroy().catch(() => {});
    if (googlePay) googlePay.destroy().catch(() => {});
    card = null;
    applePay = null;
    googlePay = null;
  };

  const computeTotals = () => {
    const discount = state.promo ? state.promo.discountCents : 0;
    const tip = state.tipMode === 'custom'
      ? Math.max(0, Math.min(50000, Math.round(state.customTipCents)))
      : Math.round(subtotal * state.tipRate);
    const deliveryFee = isDelivery && quote ? quote.feeCents : 0;
    const p = computeOrderPricing({
      subtotalCents: subtotal,
      promoDiscountCents: discount,
      deliveryFeeCents: deliveryFee,
      tipCents: tip,
      orderType: isDelivery ? 'DELIVERY' : 'PICKUP',
      feeConfig,
      taxConfig
    });
    return {
      ...p,
      discount: p.promoDiscountCents,
      tax: p.taxCents,
      tip: p.tipCents,
      deliveryFee: p.deliveryFeeCents,
      serviceFee: p.guestServiceFeeCents,
      deliveryServiceFee: isDelivery ? p.guestServiceFeeCents : 0,
      total: p.totalCents
    };
  };

  const syncWalletAmount = () => {
    if (!paymentRequest) return;
    try {
      const t = computeTotals();
      paymentRequest.update({
        total: { amount: (t.total / 100).toFixed(2), label: 'Korean BBQ' }
      });
    } catch (e) {}
  };

  const summaryRowsHtml = cart.lines.map((l) => `<div class="co-summary-row">
      <span>${esc(l.qty)}× ${esc(l.name)}</span>
      <span>${money(l.cents * l.qty)}</span>
    </div>`).join('');

  const deliveryDisplayAddr = (quote && quote.formattedAddress) || addr.formattedAddress || `${addr.street || ''}, ${addr.city || ''}`;
  const paused = isDelivery ? cfg.pauseDelivery : cfg.pausePickup;

  const deliveryDetailsSummary = isDelivery ? [
    addr.addressType || 'House',
    addr.dropoffMethod === 'Hand to me' ? 'Hand to me' : 'Leave at door',
    addr.gateCode ? `Gate #${addr.gateCode}` : ''
  ].filter(Boolean).join(' · ') : '';

  root.innerHTML = `<div class="sheet-backdrop" data-close>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Checkout">
      <button type="button" class="sheet-close" data-close aria-label="Close">×</button>
      <h2>${isDelivery ? 'Delivery Checkout' : 'Pickup Checkout'}</h2>

      ${paused ? `<div class="notice error">${esc(cfg.pauseMessage || `Online ${isDelivery ? 'delivery' : 'pickup'} is temporarily paused.`)}</div>` : ''}

      <div class="addr-verified" style="margin-top:10px;margin-bottom:10px">
        <div>
          <span class="addr-verified-badge">${isDelivery ? 'Direct Courier' : 'Pickup'}</span>
          <div style="font-weight:700;color:var(--ink);font-size:13px">
            ${isDelivery ? esc(deliveryDisplayAddr) : esc(APP_CONFIG.store.address)}
          </div>
          ${isDelivery && deliveryDetailsSummary ? `<div style="font-size:12px;color:var(--ink-soft);margin-top:2px">${esc(deliveryDetailsSummary)}</div>` : ''}
          ${isDelivery && quote ? `<div style="font-size:12px;color:var(--muted)">Est. ~${esc(quote.etaMinutes)}–${esc(quote.etaMinutes + 10)} min</div>` : '<div style="font-size:12px;color:var(--muted)">Ready in ~20 min</div>'}
        </div>
        <button type="button" class="btn btn-ghost btn-sm" data-change-fulfillment>Change</button>
      </div>

      <div class="co-summary">
        <div class="co-summary-head">
          <span>Order Summary</span>
          <span>${itemCount} ${itemCount === 1 ? 'item' : 'items'}</span>
        </div>
        ${summaryRowsHtml}
      </div>

      <div class="field-row-2">
        <label class="field" style="margin:0">
          <span>Full Name *</span>
          <input id="co-name" autocomplete="name" value="${esc(saved.name || '')}" />
        </label>
        <label class="field" style="margin:0">
          <span>Mobile Phone *</span>
          <input id="co-phone" type="tel" autocomplete="tel" inputmode="tel" placeholder="(864) 555-0199" value="${esc(saved.phone || '')}" />
        </label>
      </div>

      <label class="field">
        <span>Email (for receipt)</span>
        <input id="co-email" type="email" autocomplete="email" value="${esc(saved.email || '')}" />
      </label>

      <label class="field">
        <span>${isDelivery ? 'Kitchen & Drop-off Note' : 'Kitchen Note'}</span>
        <textarea id="co-note" rows="2" maxlength="300" placeholder="Allergies, utensils, leave at door…"></textarea>
      </label>

      <div class="field">
        <span>Promo Code</span>
        <div style="display:flex;gap:8px">
          <input id="co-promo" style="flex:1;text-transform:uppercase" placeholder="Enter code" value="${esc(initialPromoCode || '')}" />
          <button type="button" class="btn btn-ghost btn-sm" data-apply-promo>Apply</button>
        </div>
        <div id="co-promo-msg"></div>
      </div>

      <div class="field">
        <span>${isDelivery ? 'Driver Tip' : 'Tip'}</span>
        <div class="seg seg-5" id="co-tips">
          ${TIP_PRESETS.map((r) => `<button type="button" data-tip="${r}" class="${state.tipMode === 'preset' && r === state.tipRate ? 'is-active' : ''}">${r ? `${Math.round(r * 100)}%` : 'No Tip'}</button>`).join('')}
          <button type="button" data-tip-custom class="${state.tipMode === 'custom' ? 'is-active' : ''}">Custom</button>
        </div>
        <div id="co-custom-tip-wrap" style="margin-top:8px" hidden>
          <input id="co-custom-tip" type="number" min="0" max="500" step="0.50" inputmode="decimal" placeholder="Custom tip ($)" />
        </div>
      </div>

      <div class="totals" id="co-totals"></div>

      <label class="check">
        <input id="co-optin" type="checkbox" ${saved.marketingOptIn ? 'checked' : ''} />
        <span>Text or email me exclusive promo codes & specials from Korean BBQ (optional, unsubscribe anytime).</span>
      </label>

      <div id="wallet-row" class="wallet-row" hidden>
        <div id="apple-pay-button" class="wallet-btn" hidden></div>
        <div id="google-pay-button" class="wallet-btn" hidden></div>
      </div>

      <div id="card-container"></div>
      <div id="co-error"></div>
      <button type="button" class="btn btn-primary btn-block" data-pay>Pay</button>
    </div></div>`;

  const $ = (sel) => root.querySelector(sel);

  const updatePayButtonState = () => {
    const payBtn = $('[data-pay]');
    if (!payBtn) return;
    const t = computeTotals();
    if (state.submitting) {
      payBtn.disabled = true;
      payBtn.textContent = isDelivery ? 'Placing Delivery Order…' : 'Processing Payment…';
      return;
    }
    const missingQuote = isDelivery && (!quote || !quote.quoteToken);
    const belowMin = isDelivery && minOrderCents > 0 && t.discountedFoodCents < minOrderCents;
    payBtn.disabled = !cfg.configured || paused || missingQuote || belowMin;
    payBtn.textContent = belowMin
      ? `Min. ${money(minOrderCents)} for Delivery`
      : `Pay · ${money(t.total)}`;
  };

  const drawTotals = () => {
    const t = computeTotals();
    const serviceFeeLabel = formatOnlineServiceFeeLabel(feeConfig, isDelivery);
    const belowMin = isDelivery && minOrderCents > 0 && t.discountedFoodCents < minOrderCents;
    const minBannerHtml = belowMin
      ? `<div class="min-order-banner">
          <strong>Add ${money(minOrderCents - t.discountedFoodCents)} more for delivery</strong>
          <span>Delivery requires a ${money(minOrderCents)} food minimum (after promo discounts).</span>
        </div>`
      : '';
    $('#co-totals').innerHTML = `
      <div><span>Subtotal</span><span>${money(subtotal)}</span></div>
      ${t.discount ? `<div class="discount-row"><span>Promo (${esc(state.promo.code)})</span><span>−${money(t.discount)}</span></div>` : ''}
      <div>
        <button type="button" class="fee-info-btn" data-co-toggle-pop="tax" aria-expanded="${state.taxPopOpen}" aria-controls="co-tax-pop">
          <span>Tax</span><span class="fee-info-glyph" aria-hidden="true">ⓘ</span>
        </button>
        <span>${money(t.tax)}</span>
      </div>
      <div id="co-tax-pop" class="tax-popover" ${state.taxPopOpen ? '' : 'hidden'}>${esc(TAX_POPOVER_TEXT)}</div>
      ${isDelivery ? `<div><span>Delivery fee</span><span>${money(t.deliveryFee)}</span></div>` : ''}
      ${t.serviceFee > 0 ? `
        <div>
          <button type="button" class="fee-info-btn" data-co-toggle-pop="fee" aria-expanded="${state.feePopOpen}" aria-controls="co-fee-pop">
            <span>${esc(serviceFeeLabel)}</span><span class="fee-info-glyph" aria-hidden="true">ⓘ</span>
          </button>
          <span>${money(t.serviceFee)}</span>
        </div>
        <div id="co-fee-pop" class="tax-popover" ${state.feePopOpen ? '' : 'hidden'}>
          ${esc(SERVICE_FEE_POPOVER_TEXT)}
          <button type="button" class="tax-popover-link" data-co-direct-pricing>How we compare ⓘ</button>
        </div>
      ` : ''}
      <div><span>${isDelivery ? 'Driver tip' : 'Tip'}</span><span>${money(t.tip)}</span></div>
      <div class="grand"><span>Total</span><span>${money(t.total)}</span></div>
      ${minBannerHtml}
      <div class="fee-footnote">
        <p>${esc(CHECKOUT_FOOTNOTE_TAX)}</p>
        <p>${esc(CHECKOUT_FOOTNOTE_FEES)}</p>
      </div>`;
    updatePayButtonState();
    syncWalletAmount();
  };

  const showConfirmation = (result, savedOrder) => {
    cleanupPayments();
    const isDel = result.orderType === 'DELIVERY';
    const del = result.delivery || null;
    const providerLabel = del ? formatProviderName(del.provider) : '';
    const trackingUrl = del && del.trackingUrl ? del.trackingUrl : '';
    const etaText = del && del.etaMinutes
      ? `Est. ~${del.etaMinutes}–${del.etaMinutes + 10} min`
      : (result.pickupSummary && result.pickupSummary.pickupWhen);

    root.innerHTML = `<div class="sheet-backdrop" data-done-close>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Order Confirmed">
        <div class="confirm-box">
          <div class="confirm-check" aria-hidden="true">✓</div>
          <h2>Order Confirmed!</h2>
          <div style="font-size:15px;font-weight:700;color:var(--accent)">Order #${esc(result.orderShortCode)} · ${money(result.totalCents)}</div>
          <div class="confirm-meta">
            <div><strong>Type:</strong> ${isDel ? 'Delivery' : 'Pickup'}</div>
            ${isDel && providerLabel ? `<div><strong>Courier:</strong> ${esc(providerLabel)}</div>` : ''}
            ${etaText ? `<div><strong>ETA:</strong> ${esc(etaText)}</div>` : ''}
            ${isDel && del && del.formattedAddress ? `<div><strong>Drop-off:</strong> ${esc(del.formattedAddress)}</div>` : `<div><strong>Pickup:</strong> ${esc(APP_CONFIG.store.address)}</div>`}
          </div>
          ${trackingUrl ? `<div style="margin:14px 0">
            <a class="btn-track" href="${esc(trackingUrl)}" target="_blank" rel="noopener">📍 Track Live Delivery</a>
          </div>` : ''}
          ${isDel && del && del.dispatchWarning ? `<div class="notice error">${esc(del.dispatchError || 'Please call the restaurant to confirm courier dispatch.')} (${esc(APP_CONFIG.store.phoneDisplay)})</div>` : ''}
          <div style="display:grid;gap:8px;margin-top:14px">
            <button type="button" class="btn btn-ghost btn-block" data-done-receipt>View Receipt</button>
            <button type="button" class="btn btn-dark btn-block" data-done-orders>View in Orders</button>
          </div>
        </div>
      </div></div>`;

    root.onclick = (ev) => {
      if (ev.target.closest('[data-done-receipt]')) {
        openReceiptModal(root, savedOrder, {
          feeConfig,
          onClose: () => { if (onSuccess) onSuccess(result); }
        });
        return;
      }
      if (ev.target.matches('[data-done-close]') || ev.target.closest('[data-done-orders]')) {
        root.innerHTML = '';
        if (onSuccess) onSuccess(result);
      }
    };
  };

  const submitPaymentWithToken = async (sourceId) => {
    const name = ($('#co-name').value || '').trim();
    const phone = ($('#co-phone').value || '').trim();
    const email = ($('#co-email').value || '').trim();
    const marketingOptIn = Boolean($('#co-optin').checked);
    const aptVal = ($('#co-apt') && $('#co-apt').value || '').trim();
    const noteRaw = ($('#co-note') && $('#co-note').value || '').trim();
    const extraParts = [aptVal ? `Apt/Suite: ${aptVal}` : '', noteRaw].filter(Boolean).join(' · ');
    const combinedDropoff = isDelivery
      ? composeDropoffNotes(addr, extraParts)
      : noteRaw;

    if (!name || phone.replace(/\D/g, '').length < 10) {
      $('#co-error').innerHTML = '<div class="notice error">Please enter your name and a valid 10-digit phone number.</div>';
      return false;
    }
    if (isDelivery && (!quote || !quote.quoteToken)) {
      $('#co-error').innerHTML = '<div class="notice error">Please verify your delivery address in Tray first.</div>';
      return false;
    }
    const preTotals = computeTotals();
    if (isDelivery && minOrderCents > 0 && preTotals.discountedFoodCents < minOrderCents) {
      $('#co-error').innerHTML = `<div class="notice error">Delivery requires a minimum order of ${money(minOrderCents)}. Please add ${money(minOrderCents - preTotals.discountedFoodCents)} more.</div>`;
      return false;
    }

    saveCustomerProfile({
      name,
      phone,
      email,
      marketingOptIn,
      address: isDelivery ? { ...addr, apt: aptVal } : undefined
    });

    state.submitting = true;
    $('#co-error').innerHTML = '';
    updatePayButtonState();

    try {
      const cartSnapshot = cart.lines.map((l) => ({ ...l }));
      const endpoint = isDelivery ? '/api/delivery-checkout' : '/api/pickup-checkout';
      const payload = {
        orderType: state.mode,
        sourceId,
        customerName: name,
        customerPhone: phone,
        customerEmail: email,
        marketingOptIn,
        promoCode: state.promo ? state.promo.code : '',
        pickupType: 'ASAP',
        note: noteRaw,
        dropoffNotes: combinedDropoff,
        tipCents: preTotals.tip,
        items: cart.toPayload()
      };
      if (isDelivery) payload.quoteToken = quote.quoteToken;

      const result = await postJson(endpoint, payload);
      if (!result.ok) throw new Error(result.error || 'Payment failed.');

      const orderRecord = {
        env: result.env || cfg.env || 'sandbox',
        orderId: result.orderId || '',
        orderShortCode: result.orderShortCode,
        orderType: result.orderType || state.mode,
        paymentId: result.paymentId || '',
        customerName: name,
        customerPhone: phone,
        customerEmail: email,
        subtotalCents: result.subtotalCents,
        discountCents: result.discountCents || 0,
        promoDiscountCents: result.promoDiscountCents ?? result.discountCents ?? 0,
        discountedFoodCents: result.discountedFoodCents ?? Math.max(0, (result.subtotalCents || 0) - (result.promoDiscountCents ?? result.discountCents ?? 0)),
        promoCode: result.promoCode || '',
        deliveryFeeCents: result.deliveryFeeCents || 0,
        guestServiceFeeCents: result.guestServiceFeeCents ?? result.serviceFeeCents ?? 0,
        serviceFeeCents: result.guestServiceFeeCents ?? result.serviceFeeCents ?? 0,
        stateTaxableBaseCents: result.stateTaxableBaseCents ?? preTotals.stateTaxableBaseCents,
        scStateTaxCents: result.scStateTaxCents ?? preTotals.scStateTaxCents,
        localHospitalityTaxCents: result.localHospitalityTaxCents ?? preTotals.localHospitalityTaxCents,
        taxCents: result.taxCents || 0,
        tipCents: result.tipCents || 0,
        totalCents: result.totalCents,
        platformAppFeeCents: result.platformAppFeeCents ?? preTotals.platformAppFeeCents,
        absorbedCardFeeCents: result.absorbedCardFeeCents ?? preTotals.absorbedCardFeeCents,
        feePlanMode: result.feePlanMode || feeConfig.mode,
        receiptUrl: result.receiptUrl || '',
        when: result.pickupSummary && result.pickupSummary.pickupWhen,
        items: result.pickupSummary && result.pickupSummary.items,
        cartLines: cartSnapshot,
        delivery: result.delivery || null,
        createdAt: Date.now()
      };
      saveOrderRecord(orderRecord);

      cart.clear();
      showConfirmation(result, orderRecord);
      return true;
    } catch (err) {
      state.submitting = false;
      $('#co-error').innerHTML = `<div class="notice error">${esc(err.message || 'Unable to complete payment.')}</div>`;
      updatePayButtonState();
      return false;
    }
  };

  drawTotals();

  if (initialPromoCode) {
    postJson('/api/promo-validate', {
      code: initialPromoCode,
      subtotalCents: subtotal,
      orderType: state.mode
    }).then((r) => {
      if (destroyed) return;
      state.promo = r.ok ? r.promo : null;
      const msgEl = $('#co-promo-msg');
      if (msgEl) {
        msgEl.innerHTML = `<div class="notice ${r.ok ? 'success' : ''}">${esc(r.ok ? `${r.promo.label} applied (−${money(r.promo.discountCents)})` : r.error)}</div>`;
      }
      drawTotals();
    }).catch(() => {});
  }

  if (cfg.configured) {
    try {
      await loadScript(SDK_URL[cfg.env === 'production' ? 'production' : 'sandbox']);
      if (destroyed || !window.Square) return;
      payments = window.Square.payments(cfg.appId, cfg.locationId);
      card = await payments.card();
      if (destroyed) return;
      await card.attach('#card-container');

      if (location.protocol === 'https:') {
        try {
          const initialTotal = computeTotals().total;
          paymentRequest = payments.paymentRequest({
            countryCode: 'US',
            currencyCode: 'USD',
            total: { amount: (Math.max(100, initialTotal) / 100).toFixed(2), label: 'Korean BBQ' }
          });
        } catch (e) { paymentRequest = null; }

        if (paymentRequest) {
          let hasAnyWallet = false;
          if (typeof window.ApplePaySession !== 'undefined' && typeof window.ApplePaySession.canMakePayments === 'function' && window.ApplePaySession.canMakePayments()) {
            try {
              applePay = await payments.applePay(paymentRequest);
              const apEl = $('#apple-pay-button');
              if (apEl && !destroyed) {
                apEl.hidden = false;
                hasAnyWallet = true;
                apEl.onclick = async () => {
                  try {
                    const tok = await applePay.tokenize();
                    if (tok && tok.status === 'OK') await submitPaymentWithToken(tok.token);
                  } catch (err) {
                    $('#co-error').innerHTML = `<div class="notice error">${esc(err.message || 'Apple Pay could not complete.')}</div>`;
                  }
                };
              }
            } catch (e) { applePay = null; }
          }

          try {
            googlePay = await payments.googlePay(paymentRequest);
            const gpEl = $('#google-pay-button');
            if (gpEl && !destroyed) {
              await googlePay.attach('#google-pay-button');
              gpEl.hidden = false;
              hasAnyWallet = true;
              gpEl.onclick = async () => {
                try {
                  const tok = await googlePay.tokenize();
                  if (tok && tok.status === 'OK') await submitPaymentWithToken(tok.token);
                } catch (err) {
                  $('#co-error').innerHTML = `<div class="notice error">${esc(err.message || 'Google Pay could not complete.')}</div>`;
                }
              };
            }
          } catch (e) { googlePay = null; }

          const walletRow = $('#wallet-row');
          if (walletRow && hasAnyWallet) walletRow.hidden = false;
        }
      }
    } catch (err) {
      if (!destroyed) {
        $('#co-error').innerHTML = `<div class="notice error">${esc(err.message || 'Card form failed to load.')}</div>`;
      }
    }
  }

  const customTipInput = $('#co-custom-tip');
  if (customTipInput) {
    customTipInput.addEventListener('input', () => {
      const val = parseFloat(customTipInput.value);
      state.customTipCents = Number.isFinite(val) && val >= 0 ? Math.min(50000, Math.round(val * 100)) : 0;
      drawTotals();
    });
  }

  root.onclick = async (e) => {
    const t = e.target;
    if (t.matches('[data-close]')) {
      cleanupPayments();
      root.innerHTML = '';
      return;
    }

    if (t.closest('[data-change-fulfillment]')) {
      cleanupPayments();
      root.innerHTML = '';
      if (onChangeFulfillment) onChangeFulfillment();
      return;
    }

    const popBtn = t.closest('[data-co-toggle-pop]');
    if (popBtn) {
      const which = popBtn.dataset.coTogglePop;
      if (which === 'tax') state.taxPopOpen = !state.taxPopOpen;
      else if (which === 'fee') state.feePopOpen = !state.feePopOpen;
      return drawTotals();
    }

    if (t.closest('[data-co-direct-pricing]')) {
      openDirectPricingModal(root, { feeConfig, deliveryEnabled: feeConfig.deliveryEnabled });
      return;
    }

    const tipBtn = t.closest('[data-tip]');
    if (tipBtn) {
      state.tipMode = 'preset';
      state.tipRate = Number(tipBtn.dataset.tip);
      root.querySelectorAll('#co-tips button').forEach((b) => b.classList.toggle('is-active', b === tipBtn));
      $('#co-custom-tip-wrap').hidden = true;
      return drawTotals();
    }

    const customBtn = t.closest('[data-tip-custom]');
    if (customBtn) {
      state.tipMode = 'custom';
      root.querySelectorAll('#co-tips button').forEach((b) => b.classList.toggle('is-active', b === customBtn));
      $('#co-custom-tip-wrap').hidden = false;
      const inp = $('#co-custom-tip');
      if (inp) inp.focus();
      return drawTotals();
    }

    if (t.closest('[data-apply-promo]')) {
      const code = String($('#co-promo').value || '').trim();
      if (!code) {
        state.promo = null;
        $('#co-promo-msg').innerHTML = '';
        return drawTotals();
      }
      const r = await postJson('/api/promo-validate', {
        code,
        subtotalCents: subtotal,
        orderType: state.mode
      });
      state.promo = r.ok ? r.promo : null;
      $('#co-promo-msg').innerHTML = `<div class="notice ${r.ok ? 'success' : 'error'}">${esc(r.ok ? `${r.promo.label} applied (−${money(r.promo.discountCents)})` : r.error)}</div>`;
      return drawTotals();
    }

    const payBtn = t.closest('[data-pay]');
    if (payBtn && !payBtn.disabled) {
      if (!card) {
        $('#co-error').innerHTML = '<div class="notice error">Payment card form is not ready yet.</div>';
        return;
      }
      try {
        const tok = await card.tokenize();
        if (tok.status !== 'OK') {
          throw new Error((tok.errors && tok.errors[0] && tok.errors[0].message) || 'Please check your card details.');
        }
        await submitPaymentWithToken(tok.token);
      } catch (err) {
        $('#co-error').innerHTML = `<div class="notice error">${esc(err.message)}</div>`;
      }
    }
  };
}
