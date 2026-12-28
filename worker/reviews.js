/* Reviews, tied to paid orders.

   When Square reports a paid discovery set we keep the receipt number, the six
   scents and a keyed hash of the buyer's email (never the email itself). A review
   is accepted only if the email and receipt match one of those orders, only for
   scents in that order, and only once per scent. */
import { SCENTS } from './scents.js';
import { demoDb } from './demo-reviews.js';

export const QUESTIONS = {
  bottle: { label: 'Would you buy a full 30 mL bottle?', options: { yes: 'Yes', maybe: 'Maybe', no: 'No' }, required: true },
  lasts: { label: 'How long could you smell it on your skin?', options: { u2: 'Under 2 hours', u4: '2 to 4 hours', u8: '4 to 8 hours', o8: 'Over 8 hours' } },
  wear: { label: 'When would you wear it?', options: { day: 'Day', either: 'Either', night: 'Night' } },
};

/* The only grounds for hiding a review. A low rating is not one of them:
   the reviews page promises that, and hiding criticism can break the FTC's
   rule on consumer reviews (16 CFR 465). */
export const HIDE_REASONS = ['Abusive or hateful', 'Shares personal information', 'Not about the scent', 'Spam or advertising'];

export const WAIT_DAYS = 3;       // reviews open this long after payment
const MAX_TEXT = 1000;
const MAX_NAME = 40;
const FEED_LIMIT = 500;           // newest reviews sent to the page; totals always count all
const DAY = 86400000;

export function openReviews(env) {
  if (env.STORE_MODE === 'demo') return service(demoDb, 'demo');
  if (env.DB && env.REVIEW_SECRET) return service(d1(env.DB, env.STORE_MODE), env.REVIEW_SECRET);
  return null;
}

export function summarise(reviews) {
  const tally = (key) => Object.fromEntries(
    Object.keys(QUESTIONS[key].options).map((o) => [o, reviews.filter((r) => r[key] === o).length]));
  const count = reviews.length;
  return {
    count,
    average: count ? Math.round(reviews.reduce((n, r) => n + r.stars, 0) / count * 10) / 10 : null,
    stars: [5, 4, 3, 2, 1].map((n) => reviews.filter((r) => r.stars === n).length),
    written: reviews.filter((r) => r.body).length,
    bottle: tally('bottle'), lasts: tally('lasts'), wear: tally('wear'),
  };
}

const bad = (error, status = 400) => ({ status, error });

function service(db, secret) {
  async function hashEmail(email) {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const mac = await crypto.subtle.sign('HMAC', key, enc.encode(email.trim().toLowerCase()));
    return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  const tidyReceipt = (r) => r.replace(/[#\s]/g, '').toUpperCase();
  const visible = async () => (await db.allReviews()).filter((r) => !r.hidden);

  async function match({ email, receipt } = {}) {
    if (typeof email !== 'string' || typeof receipt !== 'string' || !email.includes('@') || !receipt.trim()) {
      return bad('Enter the email and receipt number from your order.');
    }
    const order = await db.findOrder(tidyReceipt(receipt), await hashEmail(email));
    if (!order) return bad("We couldn't match that email and receipt number. Check both on the receipt Square emailed you.", 404);
    const opens = Date.parse(order.paidAt) + WAIT_DAYS * DAY;
    if (opens > Date.now()) {
      const on = new Date(opens).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'America/Los_Angeles' });
      return bad(`We found your order. Reviews for it open on ${on}, once it has had time to arrive.`, 425);
    }
    return { order, done: await db.reviewedScents(order.orderId) };
  }

  return {
    async saveOrder({ orderId, receipt, email, scents, paidAt }) {
      await db.saveOrder({ orderId, receipt: tidyReceipt(receipt), emailHash: await hashEmail(email), scents, paidAt });
    },

    async ratings() {
      const all = await visible();
      return Object.fromEntries(SCENTS.map((s) => {
        const { average, count } = summarise(all.filter((r) => r.scent === s.id));
        return [s.id, { average, count }];
      }));
    },

    async published() {
      const all = await visible();
      const summary = { all: summarise(all) };
      for (const s of SCENTS) summary[s.id] = summarise(all.filter((r) => r.scent === s.id));
      return {
        questions: QUESTIONS,
        summary,
        reviews: all.slice(0, FEED_LIMIT).map(({ orderId, hidden, ...r }) => r),
      };
    },

    async find(body) {
      const m = await match(body || {});
      if (m.error) return m;
      return { questions: QUESTIONS, scents: m.order.scents.map((id) => ({ id, done: m.done.includes(id) })) };
    },

    async submit(body) {
      const m = await match(body || {});
      if (m.error) return m;
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name || name.length > MAX_NAME) return bad('Add the name to show with your review.');
      if (!Array.isArray(body.reviews) || !body.reviews.length) return bad('Rate at least one scent.');

      const rows = [];
      for (const r of body.reviews) {
        if (!r || !m.order.scents.includes(r.scent) || rows.some((x) => x.scent === r.scent)) return bad('That scent was not in this order.');
        if (m.done.includes(r.scent)) return bad('You have already reviewed that scent.', 409);
        if (![1, 2, 3, 4, 5].includes(r.stars)) return bad('Choose 1 to 5 stars.');
        const text = typeof r.body === 'string' ? r.body.trim() : '';
        if (text.length > MAX_TEXT) return bad(`Keep each review under ${MAX_TEXT} characters.`);
        if (/https?:|www\./i.test(text + name)) return bad('Please leave out web links.');
        const answers = {};
        for (const [key, q] of Object.entries(QUESTIONS)) {
          const a = r[key] || null;
          if (a ? !Object.hasOwn(q.options, a) : q.required) return bad(`Answer "${q.label}" for each scent you rate.`);
          answers[key] = a;
        }
        rows.push({ id: crypto.randomUUID(), orderId: m.order.orderId, scent: r.scent, stars: r.stars, ...answers, body: text, name, createdAt: new Date().toISOString() });
      }
      await db.addReviews(rows);
      return { posted: rows.length };
    },

    /* For the owner: what to make in 30 mL. */
    async studio() {
      const [all, orders] = [await db.allReviews(), await db.allOrders()];
      const shown = all.filter((r) => !r.hidden);
      return {
        questions: QUESTIONS,
        reasons: HIDE_REASONS,
        sets: orders.length,
        scents: SCENTS.map((s) => ({
          id: s.id,
          chosen: orders.filter((o) => o.scents.includes(s.id)).length,
          ...summarise(shown.filter((r) => r.scent === s.id)),
        })),
        reviews: all.map(({ orderId, ...r }) => r),
      };
    },

    async hide({ id, reason } = {}) {
      if (typeof id !== 'string' || (reason !== null && !HIDE_REASONS.includes(reason))) return bad('Choose a reason from the list.');
      await db.setHidden(id, reason);
      return { ok: true };
    },
  };
}

/* Cloudflare D1. Test and real data share a database but never mix (`mode`). */
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS orders (
     order_id TEXT PRIMARY KEY, mode TEXT NOT NULL, receipt TEXT NOT NULL,
     email_hash TEXT NOT NULL, scents TEXT NOT NULL, paid_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS reviews (
     id TEXT PRIMARY KEY, mode TEXT NOT NULL, order_id TEXT NOT NULL, scent TEXT NOT NULL,
     stars INTEGER NOT NULL, bottle TEXT NOT NULL, lasts TEXT, wear TEXT,
     body TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL, hidden TEXT,
     UNIQUE (order_id, scent))`,
];
const ready = new WeakMap();

function d1(DB, mode) {
  async function run(sql, ...args) {
    if (!ready.has(DB)) ready.set(DB, DB.batch(SCHEMA.map((s) => DB.prepare(s))).catch((e) => { ready.delete(DB); throw e; }));
    await ready.get(DB);
    return (await DB.prepare(sql).bind(...args).all()).results;
  }
  const order = (o) => ({ orderId: o.order_id, scents: JSON.parse(o.scents), paidAt: o.paid_at });
  return {
    saveOrder: (o) => run('INSERT OR IGNORE INTO orders VALUES (?,?,?,?,?,?)',
      o.orderId, mode, o.receipt, o.emailHash, JSON.stringify(o.scents), o.paidAt),
    findOrder: async (receipt, emailHash) => (await run(
      'SELECT * FROM orders WHERE mode=? AND receipt=? AND email_hash=? ORDER BY paid_at DESC LIMIT 1', mode, receipt, emailHash)).map(order)[0],
    allOrders: async () => (await run('SELECT * FROM orders WHERE mode=?', mode)).map(order),
    reviewedScents: async (orderId) => (await run('SELECT scent FROM reviews WHERE order_id=?', orderId)).map((r) => r.scent),
    addReviews: async (rows) => {
      for (const r of rows) {
        await run('INSERT OR IGNORE INTO reviews VALUES (?,?,?,?,?,?,?,?,?,?,?,NULL)',
          r.id, mode, r.orderId, r.scent, r.stars, r.bottle, r.lasts, r.wear, r.body, r.name, r.createdAt);
      }
    },
    allReviews: async () => (await run('SELECT * FROM reviews WHERE mode=? ORDER BY created_at DESC', mode))
      .map(({ mode: _, order_id, created_at, ...r }) => ({ ...r, orderId: order_id, createdAt: created_at })),
    setHidden: (id, reason) => run('UPDATE reviews SET hidden=? WHERE id=? AND mode=?', reason, id, mode),
  };
}
