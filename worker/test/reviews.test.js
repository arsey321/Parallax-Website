/* Run: node --test worker/test/*.test.js
   Real SQL, on an in-memory SQLite database behind D1's interface. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../index.js';

const SITE = 'https://shop.test';
const SIX = ['rose-hive', 'rose-spark', 'santal-eclipse', 'santal-solstice', 'osmanthus-lacquer', 'osmanthus-teahouse'];
const DAY = 86400000;

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
  });
  return { raw: db, prepare, batch: async (list) => Promise.all(list.map((s) => s.all())) };
}
const setup = (more = {}) => ({
  STORE_MODE: 'sandbox', SQUARE_ACCESS_TOKEN: 't', SQUARE_LOCATION_ID: 'L1', SQUARE_WEBHOOK_KEY: 'k',
  REVIEW_SECRET: 's', STUDIO_KEY: 'open sesame', DB: fakeD1(), ...more,
});

async function call(env, method, path, body, headers = {}) {
  const res = await worker.fetch(new Request(SITE + path, { method, headers, body: body && JSON.stringify(body) }), env);
  return { status: res.status, ...(await res.json()) };
}

/* A purchase, arriving the way Square reports it. */
async function pay(env, { id = 'O1', receipt = 'aB3x', email = 'Buyer@Example.com', days = 10, tag = 'discovery-set', status = 'COMPLETED' } = {}) {
  globalThis.fetch = async (url) => new Response(JSON.stringify(String(url).includes('/orders/') ? {
    order: { id, location_id: 'L1', version: 1, metadata: { store: tag, ship_state: 'CA', scents: SIX.join(',') }, line_items: [],
      fulfillments: [{ uid: 'F', type: 'SHIPMENT', shipment_details: { recipient: { address: { country: 'US', administrative_district_level_1: 'CA' } } } }] },
  } : {}));
  const body = JSON.stringify({ data: { object: { payment: { status, order_id: id, receipt_number: receipt, buyer_email_address: email, created_at: new Date(Date.now() - days * DAY).toISOString() } } } });
  const enc = new TextEncoder(), url = SITE + '/api/square-webhook';
  const key = await crypto.subtle.importKey('raw', enc.encode('k'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = Buffer.from(await crypto.subtle.sign('HMAC', key, enc.encode(url + body))).toString('base64');
  const res = await worker.fetch(new Request(url, { method: 'POST', body, headers: { 'x-square-hmacsha256-signature': sig } }), env);
  assert.equal(res.status, 200);
}
const buyer = { email: ' buyer@example.com', receipt: '#ab3X' };
const good = (scent, more = {}) => ({ scent, stars: 5, bottle: 'yes', ...more });
const post = (env, reviews, more = {}) => call(env, 'POST', '/api/reviews', { ...buyer, name: 'Ana', reviews, ...more });
const owner = { Authorization: 'Bearer open sesame' };

test('a paid buyer can review the scents they bought, once each', async () => {
  const env = setup();
  await pay(env); await pay(env);   // Square repeats notifications
  assert.deepEqual((await call(env, 'POST', '/api/reviews/find', buyer)).scents.map((s) => s.id), SIX);
  assert.equal((await post(env, [good('rose-hive', { body: ' Lovely ', lasts: 'o8' }), good('rose-spark', { stars: 1, bottle: 'no' })])).posted, 2);
  assert.equal((await post(env, [good('rose-hive')])).status, 409);
  assert.equal((await call(env, 'POST', '/api/reviews/find', buyer)).scents.filter((s) => s.done).length, 2);
  const pub = await call(env, 'GET', '/api/reviews');
  assert.equal(pub.sample, false);
  assert.equal(pub.summary.all.average, 3);
  assert.deepEqual(pub.summary['rose-spark'].stars, [0, 0, 0, 0, 1]);   // the 1-star review is public
  assert.equal(pub.reviews.find((r) => r.scent === 'rose-hive').body, 'Lovely');
});

test('people who did not pay cannot review', async () => {
  const env = setup();
  await pay(env);
  await pay(env, { id: 'O2', receipt: 'POS1', tag: 'market-sale' });
  await pay(env, { id: 'O3', receipt: 'FAIL', status: 'FAILED' });
  for (const who of [{ email: 'other@example.com', receipt: 'aB3x' }, { ...buyer, receipt: 'zzzz' }, { ...buyer, receipt: 'POS1' }, { ...buyer, receipt: 'FAIL' }]) {
    assert.equal((await call(env, 'POST', '/api/reviews/find', who)).status, 404);
    assert.equal((await post(env, [good('rose-hive')], who)).status, 404);
  }
  assert.equal((await call(env, 'POST', '/api/reviews/find', {})).status, 400);
  assert.equal((await call(env, 'GET', '/api/reviews')).summary.all.count, 0);
});

test('a scent outside the order, a bad rating, missing answers, links and long text are refused', async () => {
  const env = setup();
  await pay(env);
  for (const r of [good('vanilla-quartz'), good('rose-hive', { stars: 6 }), good('rose-hive', { stars: '5' }), { scent: 'rose-hive', stars: 5 },
    good('rose-hive', { bottle: 'constructor' }), good('rose-hive', { body: 'see www.spam.com' }), good('rose-hive', { body: 'x'.repeat(1001) }), null]) {
    assert.equal((await post(env, [r])).status, 400);
  }
  assert.equal((await post(env, [good('rose-hive'), good('rose-hive')])).status, 400);
  assert.equal((await post(env, [good('rose-hive')], { name: ' ' })).status, 400);
  assert.equal((await call(env, 'GET', '/api/reviews')).summary.all.count, 0);
});

test('reviews wait until the set has had time to arrive', async () => {
  const env = setup();
  await pay(env, { days: 1 });
  const res = await call(env, 'POST', '/api/reviews/find', buyer);
  assert.equal(res.status, 425);
  assert.match(res.error, /open on/);
});

test('the email address is never stored or published, and neither is the order', async () => {
  const env = setup();
  await pay(env); await post(env, [good('rose-hive')]);
  const stored = JSON.stringify([env.DB.raw.prepare('SELECT * FROM orders').all(), env.DB.raw.prepare('SELECT * FROM reviews').all()]);
  assert.ok(!/buyer|example\.com/i.test(stored));
  assert.ok(!/O1|ab3x|buyer/i.test(JSON.stringify(await call(env, 'GET', '/api/reviews'))));
});

test('the studio is for the owner, counts demand, and can hide only for a listed reason', async () => {
  const env = setup();
  await pay(env); await post(env, [good('rose-hive'), good('rose-spark', { bottle: 'no', stars: 2 })]);
  assert.equal((await call(env, 'GET', '/api/studio')).status, 401);
  assert.equal((await call(env, 'GET', '/api/studio', undefined, { Authorization: 'Bearer nope' })).status, 401);
  assert.equal((await call({ ...env, STUDIO_KEY: '' }, 'GET', '/api/studio', undefined, { Authorization: 'Bearer ' })).status, 401);
  const s = await call(env, 'GET', '/api/studio', undefined, owner);
  const hive = s.scents.find((x) => x.id === 'rose-hive');
  assert.deepEqual([hive.chosen, hive.bottle.yes, s.sets], [1, 1, 1]);

  const { id } = s.reviews.find((r) => r.scent === 'rose-spark');
  assert.equal((await call(env, 'POST', '/api/studio/hide', { id, reason: 'Bad rating' }, owner)).status, 400);
  assert.equal((await call(env, 'POST', '/api/studio/hide', { id, reason: 'Spam or advertising' })).status, 401);
  assert.equal((await call(env, 'POST', '/api/studio/hide', { id, reason: 'Spam or advertising' }, owner)).status, 200);
  assert.equal((await call(env, 'GET', '/api/reviews')).summary.all.count, 1);
  await call(env, 'POST', '/api/studio/hide', { id, reason: null }, owner);
  assert.equal((await call(env, 'GET', '/api/reviews')).summary.all.count, 2);
});

test('test reviews never show in production, and sample reviews only exist in the demo', async () => {
  const env = setup();
  await pay(env); await post(env, [good('rose-hive')]);
  assert.equal((await call({ ...env, STORE_MODE: 'production' }, 'GET', '/api/reviews')).summary.all.count, 0);
  const demo = await call({ STORE_MODE: 'demo' }, 'GET', '/api/reviews');
  assert.equal(demo.sample, true);
  assert.ok(demo.summary.all.count > 20);
});

test('without a database, reviews are off but the paid-order check still works', async () => {
  const env = setup({ DB: undefined });
  await pay(env);
  assert.equal((await call(env, 'GET', '/api/reviews')).status, 503);
});

test('in the demo, a posted review appears first, with a real date', async () => {
  const env = { STORE_MODE: 'demo' };
  const who = { email: 'me@example.com', receipt: 'test', name: 'Me' };
  assert.equal((await call(env, 'POST', '/api/reviews', { ...who, reviews: [good('rose-hive')] })).posted, 1);
  const { reviews } = await call(env, 'GET', '/api/reviews');
  assert.equal(reviews[0].name, 'Me');
  assert.ok(reviews.every((r) => Math.abs(Date.now() - Date.parse(r.createdAt)) < 60 * DAY));
});
