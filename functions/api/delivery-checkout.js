/**
 * POST /api/delivery-checkout
 * Dedicated alias that enforces orderType = "DELIVERY" through the unified Square + Uber Direct checkout handler.
 */

import { handleUnifiedCheckout } from './pickup-checkout.js';

export async function onRequestPost(context) {
  return handleUnifiedCheckout(context, 'DELIVERY');
}
