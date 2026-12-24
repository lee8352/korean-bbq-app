/**
 * Square Customers API auto-sync helper (Free on all Square plans).
 * Silently searches by phone number (to avoid duplicates), creates or updates the
 * customer profile in the seller's Square Customer Directory, and returns `customerId`
 * so the Square Order and Payment are automatically linked to the customer.
 *
 * Non-blocking: NEVER fails checkout if Square Customers API errors or lacks scope.
 */

function splitName(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { givenName: 'Guest', familyName: '' };
  if (parts.length === 1) return { givenName: parts[0].slice(0, 60), familyName: '' };
  return {
    givenName: parts[0].slice(0, 60),
    familyName: parts.slice(1).join(' ').slice(0, 60)
  };
}

export function sanitizeEmail(raw) {
  const email = String(raw || '').trim().slice(0, 120);
  if (!email) return '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return '';
  return email;
}

function buildSquareAddress(addr) {
  if (!addr || !addr.street || !addr.city || !addr.state || !addr.zip) return null;
  const out = {
    address_line_1: String(addr.street).trim().slice(0, 120),
    locality: String(addr.city).trim().slice(0, 60),
    administrative_area_level_1: String(addr.state).trim().toUpperCase().slice(0, 2),
    postal_code: String(addr.zip).replace(/\D/g, '').slice(0, 5),
    country: 'US'
  };
  if (addr.apt) {
    out.address_line_2 = String(addr.apt).trim().slice(0, 60);
  }
  return out;
}

export async function syncSquareCustomer({
  baseUrl,
  sqHeaders,
  customerName,
  customerPhoneE164,
  customerEmail = '',
  address = null,
  marketingOptIn = false
}) {
  if (!baseUrl || !sqHeaders || !customerPhoneE164) {
    return { customerId: '', action: 'skipped' };
  }

  const { givenName, familyName } = splitName(customerName);
  const cleanEmail = sanitizeEmail(customerEmail);
  const sqAddress = buildSquareAddress(address);
  const optInBool = Boolean(marketingOptIn);

  try {
    // 1. Search existing customer by exact E.164 phone number to prevent duplicates
    let existing = null;
    const searchRes = await fetch(`${baseUrl}/v2/customers/search`, {
      method: 'POST',
      headers: sqHeaders,
      body: JSON.stringify({
        limit: 1,
        query: {
          filter: {
            phone_number: { exact: customerPhoneE164 }
          }
        }
      })
    });
    if (searchRes.ok) {
      const searchData = await searchRes.json();
      if (Array.isArray(searchData && searchData.customers) && searchData.customers.length > 0) {
        existing = searchData.customers[0];
      }
    }

    if (existing && existing.id) {
      // 2A. Update existing customer profile with latest info without clobbering existing fields
      const updateBody = {
        given_name: givenName || existing.given_name || 'Guest',
        family_name: familyName || existing.family_name || undefined,
        phone_number: customerPhoneE164,
        preferences: { email_unsubscribed: !optInBool }
      };
      if (cleanEmail) updateBody.email_address = cleanEmail;
      if (sqAddress) updateBody.address = sqAddress;
      if (existing.version !== undefined) updateBody.version = existing.version;

      const noteTag = optInBool ? 'Direct Online Order · Marketing Opt-In: Yes' : 'Direct Online Order';
      if (!existing.note) {
        updateBody.note = noteTag;
      } else if (optInBool && !String(existing.note).includes('Marketing Opt-In: Yes')) {
        updateBody.note = `${String(existing.note).slice(0, 380)} | Marketing Opt-In: Yes`;
      }

      const updRes = await fetch(`${baseUrl}/v2/customers/${encodeURIComponent(existing.id)}`, {
        method: 'PUT',
        headers: sqHeaders,
        body: JSON.stringify(updateBody)
      });
      if (updRes.ok) {
        return { customerId: existing.id, action: 'updated' };
      }
      return { customerId: existing.id, action: 'matched' };
    }

    // 2B. Create brand-new Square Customer profile
    const createBody = {
      idempotency_key: crypto.randomUUID(),
      given_name: givenName,
      phone_number: customerPhoneE164,
      note: optInBool ? 'Direct Online Order · Marketing Opt-In: Yes' : 'Direct Online Order',
      preferences: { email_unsubscribed: !optInBool }
    };
    if (familyName) createBody.family_name = familyName;
    if (cleanEmail) createBody.email_address = cleanEmail;
    if (sqAddress) createBody.address = sqAddress;

    const createRes = await fetch(`${baseUrl}/v2/customers`, {
      method: 'POST',
      headers: sqHeaders,
      body: JSON.stringify(createBody)
    });
    if (!createRes.ok) {
      return { customerId: '', action: 'error' };
    }
    const createData = await createRes.json();
    const newId = (createData && createData.customer && createData.customer.id) || '';
    return { customerId: newId, action: newId ? 'created' : 'error' };
  } catch (err) {
    return { customerId: '', action: 'error' };
  }
}
