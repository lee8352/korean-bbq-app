/**
 * Authoritative server-side cart line resolver.
 * Re-prices every cart line from `public/data/menu.js` (shared with the frontend),
 * so client-submitted prices are never trusted.
 *
 * Cart key formats:
 *   `${id}`                → base price
 *   `${id}__${optionLabel}` → priced option (item.options[].cents) OR free choice (item.choices[])
 */

import { MENU_ITEMS } from '../../public/data/menu.js';

const ITEM_INDEX = new Map(MENU_ITEMS.map((it) => [it.id, it]));

export function resolveCatalogItem(rawItem) {
  const key = String((rawItem && rawItem.key) || '').trim();
  if (!key) return { error: 'Invalid item key in cart.' };

  const sepIdx = key.indexOf('__');
  const baseId = sepIdx === -1 ? key : key.slice(0, sepIdx);
  const optLabel = sepIdx === -1 ? '' : key.slice(sepIdx + 2).trim();
  const item = ITEM_INDEX.get(baseId);

  if (!item) {
    return { error: `Unrecognized or unavailable item: ${String((rawItem && rawItem.name) || key).slice(0, 60)}` };
  }
  if (item.online === false) {
    return { error: `${item.name} is not available for online ordering. Please call the restaurant.` };
  }
  if (!Number.isInteger(item.cents) || item.cents <= 0) {
    return { error: `${item.name} is temporarily unavailable online.` };
  }

  if (!optLabel) {
    if (Array.isArray(item.options) && item.options.length > 0) {
      return { error: `Please choose an option for ${item.name}.` };
    }
    return { entry: { name: item.name, cents: item.cents }, displayName: item.name };
  }

  const opt = Array.isArray(item.options) ? item.options.find((o) => o && o.label === optLabel) : null;
  if (opt && Number.isInteger(opt.cents) && opt.cents > 0) {
    const name = `${item.name} (${opt.label})`;
    return { entry: { name, cents: opt.cents }, displayName: name };
  }
  if (Array.isArray(item.choices) && item.choices.includes(optLabel)) {
    const name = `${item.name} (${optLabel})`;
    return { entry: { name, cents: item.cents }, displayName: name };
  }

  return { error: `Invalid option "${optLabel.slice(0, 40)}" for ${item.name}.` };
}
