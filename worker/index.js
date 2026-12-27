/* The discovery-set store API. Everything else on the site is a static file.

   GET  /api/scents          what can be chosen right now, and the price
   POST /api/checkout        { picks: [6 ids], state: "CA" } -> { url }
   POST /api/square-webhook  Square tells us an order was paid

   STORE_MODE is "demo" (made-up stock, no money), "sandbox" (Square's test
   system) or "production". Anything else, or missing keys, closes the store. */
import { SCENTS, SET_SIZE, SOLD_OUT_AT, STATES } from './scents.js';
import { demoStore } from './demo.js';
import { squareStore, signedBySquare } from './square.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

function openStore(env) {
  if (env.STORE_MODE === 'demo') return demoStore;
  const live = env.STORE_MODE === 'sandbox' || env.STORE_MODE === 'production';
  if (live && env.SQUARE_ACCESS_TOKEN && env.SQUARE_LOCATION_ID) return squareStore(env);
  throw new Error('Store is not configured');
}

function statusOf(scent, counts) {
  if (scent.comingSoon) return 'coming-soon';
  return counts[scent.id] > SOLD_OUT_AT ? 'available' : 'sold-out';
}

async function listScents(env) {
  const { price, counts } = await openStore(env).load();
  return json({
    test: env.STORE_MODE !== 'production',
    price,
    setSize: SET_SIZE,
    states: STATES,
    scents: SCENTS.map(({ comingSoon, ...s }) => ({ ...s, status: statusOf({ ...s, comingSoon }, counts) })),
  });
}

async function checkout(request, env) {
  const body = await request.json().catch(() => null);
  const picks = body && body.picks;
  const state = body && body.state;
  const known = Array.isArray(picks) && picks.every((id) => SCENTS.some((s) => s.id === id));
  if (!known || picks.length !== SET_SIZE || new Set(picks).size !== SET_SIZE) {
    return json({ error: `Choose ${SET_SIZE} different scents.` }, 400);
  }
  if (typeof state !== 'string' || !Object.hasOwn(STATES, state)) {
    return json({ error: 'We only ship to the 48 contiguous states and DC.' }, 400);
  }

  const store = openStore(env);
  const loaded = await store.load();
  const gone = picks.filter((id) => statusOf(SCENTS.find((s) => s.id === id), loaded.counts) !== 'available');
  if (gone.length) return json({ error: 'Sold out', gone }, 409);

  const url = await store.checkout({ picks, state, loaded, origin: new URL(request.url).origin });
  return json({ url });
}

async function squareWebhook(request, env) {
  const body = await request.text();
  if (!(await signedBySquare(request, body, env.SQUARE_WEBHOOK_KEY))) return json({ error: 'Bad signature' }, 403);
  const event = JSON.parse(body);
  const payment = ((event.data || {}).object || {}).payment;
  if (payment && payment.status === 'COMPLETED' && payment.order_id) {
    const problems = await openStore(env).reviewPaidOrder(payment.order_id);
    if (problems.length) console.warn(`Order ${payment.order_id}: ${problems.join('; ')}`);
  }
  return json({ ok: true });
}

export default {
  async fetch(request, env) {
    const route = request.method + ' ' + new URL(request.url).pathname;
    try {
      if (route === 'GET /api/scents') return await listScents(env);
      if (route === 'POST /api/checkout') return await checkout(request, env);
      if (route === 'POST /api/square-webhook') return await squareWebhook(request, env);
      return json({ error: 'Not found' }, 404);
    } catch (err) {
      console.error(err.message);
      return json({ error: 'The store is unavailable right now.' }, 503);
    }
  },
};
