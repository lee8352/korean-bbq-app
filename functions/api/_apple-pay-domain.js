/**
 * Apple Pay merchant domain association for THIS app's domain.
 *
 * Leave empty until Apple Pay is enabled for the Korean BBQ Square account:
 *   Square Developer Dashboard → (Korean BBQ app) → Apple Pay → Add domain → download the
 *   `apple-developer-merchantid-domain-association` file → either
 *     (a) save it as `public/.well-known/apple-developer-merchantid-domain-association`, or
 *     (b) paste its contents into the string below.
 *
 * ⚠️ Never reuse another restaurant's association file — it is bound to their Square account + domain.
 */
export const APPLE_PAY_DOMAIN_ASSOCIATION = '';
