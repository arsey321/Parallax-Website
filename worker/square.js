/* Square: stock counts, the set's price, checkout links and paid-order checks.
   Vials and the set are matched to the Square catalogue by SKU. */
import { SCENTS, SET_SKU, STATES, vialSku } from './scents.js';

const HOSTS = {
  sandbox: 'https://connect.squareupsandbox.com',
  production: 'https://connect.squareup.com',
};
const API_VERSION = '2026-12-16';
const ORDER_TAG = 'discovery-set';
const HOLD = 'HOLD - DO NOT SHIP';

export function squareStore(env) {
  const host = HOSTS[env.STORE_MODE];
  const locationId = env.SQUARE_LOCATION_ID;

  async function call(method, path, body) {
    const res = await fetch(host + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + env.SQUARE_ACCESS_TOKEN,
        'Square-Version': API_VERSION,
        'Content-Type': 'application/json',
      },
      body: body && JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const why = (data.errors || []).map((e) => `${e.code}: ${e.detail || ''}`).join('; ');
      throw new Error(`Square ${method} ${path} -> ${res.status} ${why}`);
    }
    return data;
  }

  async function catalogBySku() {
    const bySku = {};
    let cursor = '';
    do {
      const page = await call('GET', '/v2/catalog/list?types=ITEM_VARIATION' +
        (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
      for (const obj of page.objects || []) {
        const v = obj.item_variation_data || {};
        if (v.sku && !obj.is_deleted) bySku[v.sku.trim().toUpperCase()] = { id: obj.id, price: v.price_money };
      }
      cursor = page.cursor;
    } while (cursor);
    return bySku;
  }

  /* { variationId: in-stock count }. A vial Square isn't tracking has no
     entry here, which the page treats as sold out. */
  async function inStock(variationIds) {
    const counts = {};
    let cursor;
    do {
      const page = await call('POST', '/v2/inventory/counts/batch-retrieve', {
        catalog_object_ids: variationIds, location_ids: [locationId], states: ['IN_STOCK'], cursor,
      });
      for (const c of page.counts || []) counts[c.catalog_object_id] = Number(c.quantity);
      cursor = page.cursor;
    } while (cursor);
    return counts;
  }

  return {
    async load() {
      const bySku = await catalogBySku();
      const set = bySku[SET_SKU];
      if (!set || !set.price || !(set.price.amount > 0) || set.price.currency !== 'USD') {
        throw new Error(`Square needs an item with SKU ${SET_SKU} and a fixed USD price`);
      }
      const vials = {};
      for (const s of SCENTS) if (bySku[vialSku(s.id)]) vials[s.id] = bySku[vialSku(s.id)].id;
      const ids = Object.values(vials);
      const stock = ids.length ? await inStock(ids) : {};
      const counts = {};
      for (const [id, variationId] of Object.entries(vials)) counts[id] = stock[variationId];
      return { price: set.price.amount, counts, setId: set.id, vials };
    },

    /* One priced line for the set, then six $0 lines so Square takes one
       vial of each chosen scent out of stock when the order is paid. */
    async checkout({ picks, state, origin, loaded }) {
      const order = {
        location_id: locationId,
        line_items: [
          { catalog_object_id: loaded.setId, quantity: '1' },
          ...picks.map((id) => ({
            catalog_object_id: loaded.vials[id],
            quantity: '1',
            base_price_money: { amount: 0, currency: 'USD' },
          })),
        ],
        metadata: { store: ORDER_TAG, ship_state: state, scents: picks.join(',') },
      };
      if (state === 'CA' && env.CA_TAX_PERCENT) {
        order.taxes = [{ uid: 'ca-tax', name: 'California sales tax', percentage: env.CA_TAX_PERCENT, scope: 'ORDER' }];
      }
      const made = await call('POST', '/v2/online-checkout/payment-links', {
        idempotency_key: crypto.randomUUID(),
        order,
        checkout_options: {
          ask_for_shipping_address: true,
          redirect_url: origin + '/discovery-set-thanks.html',
        },
        pre_populated_data: { buyer_address: { country: 'US', administrative_district_level_1: state } },
      });

      // Never send anyone to pay a total other than the one they were shown.
      const priced = ((made.related_resources || {}).orders || [])[0] || {};
      const beforeTax = ((priced.total_money || {}).amount ?? NaN) - ((priced.total_tax_money || {}).amount || 0);
      if (beforeTax !== loaded.price) {
        await call('DELETE', '/v2/online-checkout/payment-links/' + made.payment_link.id);
        throw new Error(`Square priced the order at ${beforeTax}, expected ${loaded.price}`);
      }
      return made.payment_link.url;
    },

    /* After payment: put a HOLD note on the shipment if the address is outside
       the lower 48, or if two people bought the last vial at the same moment.
       Returns null for orders that didn't come from this page. */
    async reviewPaidOrder(orderId) {
      const { order } = await call('GET', '/v2/orders/' + encodeURIComponent(orderId));
      if (!order || (order.metadata || {}).store !== ORDER_TAG) return null;

      const problems = [];
      const shipment = (order.fulfillments || []).find((f) => f.type === 'SHIPMENT');
      const details = (shipment && shipment.shipment_details) || {};
      const recipient = details.recipient || {};
      const address = recipient.address || {};
      const region = (address.administrative_district_level_1 || '').trim().toUpperCase();
      if ((address.country || 'US') !== 'US' || !STATES[region]) {
        problems.push(`ship-to "${region || 'unknown'}" is outside the lower 48`);
      } else if (region !== order.metadata.ship_state) {
        problems.push(`customer chose ${order.metadata.ship_state} but entered ${region}, check sales tax`);
      }

      const stock = await inStock(order.line_items.map((l) => l.catalog_object_id));
      for (const line of order.line_items) {
        if (stock[line.catalog_object_id] < 0) problems.push(`${line.name} is oversold`);
      }

      if (problems.length && shipment && !(details.shipping_note || '').startsWith(HOLD)) {
        await call('PUT', '/v2/orders/' + encodeURIComponent(orderId), {
          order: {
            location_id: order.location_id,
            version: order.version,
            fulfillments: [{
              uid: shipment.uid,
              shipment_details: { shipping_note: `${HOLD}: ${problems.join('; ')}`.slice(0, 500) },
            }],
          },
        });
      }
      return { problems, scents: (order.metadata.scents || '').split(',').filter(Boolean), email: recipient.email_address };
    },
  };
}

/* Square signs each notification: HMAC-SHA256 of (URL + body), base64. */
export async function signedBySquare(request, body, key) {
  const given = request.headers.get('x-square-hmacsha256-signature');
  if (!given || !key) return false;
  const enc = new TextEncoder();
  const hmac = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  let sig;
  try { sig = Uint8Array.from(atob(given), (c) => c.charCodeAt(0)); } catch (_) { return false; }
  return crypto.subtle.verify('HMAC', hmac, sig, enc.encode(request.url + body));
}
