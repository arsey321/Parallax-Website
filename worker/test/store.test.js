/* Run: node --test worker/test/*.test.js
   Square is replaced by a small stand-in that keeps stock the way Square documents it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { SCENTS, vialSku } from '../scents.js';

const SIX = ['rose-hive', 'rose-spark', 'santal-eclipse', 'santal-solstice', 'osmanthus-lacquer', 'osmanthus-teahouse'];
const SITE = 'https://shop.test';
const HOOK = SITE + '/api/square-webhook';
const env = { STORE_MODE: 'sandbox', SQUARE_ACCESS_TOKEN: 't', SQUARE_LOCATION_ID: 'L1', SQUARE_WEBHOOK_KEY: 'k' };

function fakeSquare({ stock = {}, price = 3800, chargeVials = 0, order } = {}) {
  const calls = [];
  const variations = SCENTS.map((s) => ({ id: 'V-' + s.id, item_variation_data: { sku: vialSku(s.id) } }));
  variations.push({ id: 'V-set', item_variation_data: { sku: 'discovery-set', price_money: { amount: price, currency: 'USD' } } });
  globalThis.fetch = async (url, init) => {
    const { pathname, searchParams, host } = new URL(url);
    const body = init.body && JSON.parse(init.body);
    calls.push({ method: init.method, pathname, host, body });
    const reply = (d, status = 200) => new Response(JSON.stringify(d), { status });
    if (pathname === '/v2/catalog/list') {   // two pages, to exercise the cursor
      return searchParams.get('cursor') ? reply({ objects: variations.slice(5) }) : reply({ objects: variations.slice(0, 5), cursor: 'p2' });
    }
    if (pathname === '/v2/inventory/counts/batch-retrieve') {
      return reply({ counts: body.catalog_object_ids.filter((id) => id.slice(2) in stock)
        .map((id) => ({ catalog_object_id: id, state: 'IN_STOCK', quantity: String(stock[id.slice(2)]) })) });
    }
    if (pathname === '/v2/online-checkout/payment-links' && init.method === 'POST') {
      return reply({
        payment_link: { id: 'PL1', url: 'https://square.link/u/abc' },
        related_resources: { orders: [{ total_money: { amount: price + chargeVials * 6 }, total_tax_money: { amount: 0 } }] },
      });
    }
    if (pathname.startsWith('/v2/orders/') && init.method === 'GET') return reply({ order });
    return reply({});
  };
  return calls;
}
const plenty = Object.fromEntries(SCENTS.map((s) => [s.id, 10]));
const get = async (e = env) => (await worker.fetch(new Request(SITE + '/api/scents'), e)).json();
const buy = (picks, state = 'CA', e = env) =>
  worker.fetch(new Request(SITE + '/api/checkout', { method: 'POST', body: JSON.stringify({ picks, state }) }), e);

test('a scent is sold out at 2 left, available at 3, and sold out if Square is not tracking it', async () => {
  const { 'rose-spark': _, ...rest } = plenty;
  fakeSquare({ stock: { ...rest, 'rose-hive': 2, 'santal-eclipse': 3 } });
  const by = Object.fromEntries((await get()).scents.map((s) => [s.id, s.status]));
  assert.equal(by['rose-hive'], 'sold-out');
  assert.equal(by['santal-eclipse'], 'available');
  assert.equal(by['rose-spark'], 'sold-out');
  assert.equal(by['patchouli-cellar'], 'coming-soon');
});

test('the page never learns exact stock counts', async () => {
  fakeSquare({ stock: plenty });
  assert.ok(!/count|stock|quantity/i.test(JSON.stringify(await get())));
});

test('checkout charges the set once and takes one of each vial', async () => {
  const calls = fakeSquare({ stock: plenty });
  const res = await buy(SIX);
  assert.deepEqual(await res.json(), { url: 'https://square.link/u/abc' });
  const { order, checkout_options } = calls.at(-1).body;
  assert.deepEqual(order.line_items[0], { catalog_object_id: 'V-set', quantity: '1' });
  assert.deepEqual(order.line_items.slice(1).map((l) => l.catalog_object_id), SIX.map((id) => 'V-' + id));
  assert.ok(order.line_items.slice(1).every((l) => l.quantity === '1' && l.base_price_money.amount === 0));
  assert.equal(checkout_options.ask_for_shipping_address, true);
  assert.ok(calls.every((c) => c.host === 'connect.squareupsandbox.com'));
});

test('duplicates, wrong counts, unknown scents and bad input are refused', async () => {
  const calls = fakeSquare({ stock: plenty });
  for (const picks of [SIX.slice(0, 5), [...SIX, 'vanilla-quartz'], [...SIX.slice(0, 5), SIX[0]], [...SIX.slice(0, 5), 'nope'], null, 'abcdef']) {
    assert.equal((await buy(picks)).status, 400);
  }
  assert.equal(calls.length, 0);
});

test('Alaska, Hawaii, Puerto Rico and nonsense states are refused', async () => {
  fakeSquare({ stock: plenty });
  for (const s of ['AK', 'HI', 'PR', '', 'constructor', null]) assert.equal((await buy(SIX, s)).status, 400);
});

test('a scent that sells out before checkout stops the order, and so does one not released', async () => {
  let calls = fakeSquare({ stock: { ...plenty, 'rose-spark': 2 } });
  let res = await buy(SIX);
  assert.equal(res.status, 409);
  assert.deepEqual((await res.json()).gone, ['rose-spark']);
  assert.ok(!calls.some((c) => c.pathname.includes('payment-links')));
  res = await buy([...SIX.slice(0, 5), 'patchouli-cellar']);
  assert.equal(res.status, 409);
});

test('if Square prices the order differently, the link is deleted and nobody pays', async () => {
  const calls = fakeSquare({ stock: plenty, chargeVials: 600 });
  assert.equal((await buy(SIX)).status, 503);
  assert.deepEqual([calls.at(-1).method, calls.at(-1).pathname], ['DELETE', '/v2/online-checkout/payment-links/PL1']);
});

test('California tax is added only for CA and only when set', async () => {
  const taxed = { ...env, CA_TAX_PERCENT: '9.75' };
  for (const [state, e, expected] of [['CA', taxed, '9.75'], ['OR', taxed, undefined], ['CA', env, undefined]]) {
    const calls = fakeSquare({ stock: plenty });
    await buy(SIX, state, e);
    assert.equal(calls.at(-1).body.order.taxes?.[0].percentage, expected);
  }
});

test('a missing key or unknown mode closes the store', async () => {
  fakeSquare({ stock: plenty });
  for (const e of [{}, { STORE_MODE: 'live' }, { STORE_MODE: 'production' }, { ...env, SQUARE_ACCESS_TOKEN: '' }]) {
    assert.equal((await worker.fetch(new Request(SITE + '/api/scents'), e)).status, 503);
  }
});

async function notify(body, key = 'k') {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = Buffer.from(await crypto.subtle.sign('HMAC', k, enc.encode(HOOK + body))).toString('base64');
  return worker.fetch(new Request(HOOK, { method: 'POST', body, headers: { 'x-square-hmacsha256-signature': sig } }), env);
}
const paid = JSON.stringify({ data: { object: { payment: { status: 'COMPLETED', order_id: 'O1' } } } });
const paidOrder = (region, tag = 'discovery-set') => ({
  id: 'O1', location_id: 'L1', version: 3, metadata: { store: tag, ship_state: 'CA', scents: SIX.join(',') },
  line_items: [{ catalog_object_id: 'V-rose-hive', name: 'Rose Hive' }],
  fulfillments: [{ uid: 'F1', type: 'SHIPMENT', shipment_details: { recipient: { address: { country: 'US', administrative_district_level_1: region } } } }],
});

test('paid orders outside the lower 48 or oversold get a HOLD note; good and unrelated orders do not', async () => {
  for (const [region, left, tag, note] of [
    ['CA', 1, 'discovery-set', null],
    ['HI', 1, 'discovery-set', /HOLD.*"HI" is outside/],
    ['CA', -1, 'discovery-set', /HOLD.*Rose Hive is oversold/],
    ['HI', -1, 'market-sale', null],
  ]) {
    const calls = fakeSquare({ stock: { 'rose-hive': left }, order: paidOrder(region, tag) });
    assert.equal((await notify(paid)).status, 200);
    const put = calls.find((c) => c.method === 'PUT');
    if (note) assert.match(put.body.order.fulfillments[0].shipment_details.shipping_note, note);
    else assert.equal(put, undefined);
  }
});

test('notifications not signed by Square are refused', async () => {
  const calls = fakeSquare({ order: paidOrder('HI') });
  assert.equal((await notify(paid, 'wrong')).status, 403);
  assert.equal(calls.length, 0);
});

test('demo mode never contacts Square, and stock goes down', async () => {
  const calls = fakeSquare();
  const demo = { STORE_MODE: 'demo' };
  const six = [...SIX.slice(0, 5), 'vanilla-smolder'];
  const res = await buy(six, 'TX', demo);
  assert.match((await res.json()).url, /thanks\.html\?test=1$/);
  assert.equal((await buy(six, 'TX', demo)).status, 409);
  assert.equal((await get(demo)).test, true);
  assert.equal(calls.length, 0);
});
