/**
 * Backwards-compatible shim re-exporting from ./_fee-config.js
 */
export {
  isDeliveryEnabled,
  getTaxConfig,
  getFeeConfig,
  computeGuestServiceFeeCents,
  computeOrderPricing,
  checkDeliveryMinOrder,
  formatOnlineServiceFeeLabel
} from './_fee-config.js';

import { getFeeConfig, computeGuestServiceFeeCents } from './_fee-config.js';

export function getFeePlan(env) {
  return getFeeConfig(env);
}

export function computeStarterServiceFeeCents(plan, { orderType, subtotalCents }) {
  return computeGuestServiceFeeCents(plan, { orderType, discountedFoodCents: subtotalCents });
}
