/* Demo mode only: made-up reviews and orders, so the pages can be tried before
   anyone has bought a set. They live in memory, are labelled as samples on the
   page, and are never used once STORE_MODE is "sandbox" or "production". */
const DAY = 86400000;
/* Cloudflare's clock only runs during a request, so dates are worked out on use. */
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();

const SAMPLES = [
  ['rose-hive', 5, 'yes', 'o8', 'night', 'Maya R.', 2, 'The honey is the whole point. Thick at first, then it settles into something like warm wood. I went back to my wrist all evening.'],
  ['santal-solstice', 5, 'yes', 'u8', 'day', 'Daniel K.', 3, 'Orange peel for ten minutes and then very clean sandalwood. Easy to wear to work.'],
  ['osmanthus-teahouse', 4, 'yes', 'u4', 'day', 'Priya S.', 4, 'Smells like an actual cup of tea with apricot next to it. I wish it lasted longer.'],
  ['saffron-saddle', 2, 'no', 'o8', 'night', 'Tom W.', 5, 'Too much leather for me. Well made, but I could not get past the first hour.'],
  ['rose-hive', 5, 'yes', 'o8', 'night', 'Elena V.', 6, 'Did not think I liked rose. This is dark and a bit sticky in a good way.'],
  ['rose-spark', 4, 'maybe', 'u8', 'day', 'Chris L.', 7, 'Bright and peppery. Nice next to Rose Hive, you can tell they are the same flower.'],
  ['santal-eclipse', 5, 'yes', 'o8', 'night', 'Jordan P.', 8, 'Dense, warm sandalwood. My favorite of the six by a distance.'],
  ['vanilla-smolder', 4, 'yes', 'o8', 'night', 'Hannah B.', 9, 'Smoke first, vanilla after about half an hour. Not a dessert vanilla at all.'],
  ['osmanthus-lacquer', 3, 'maybe', 'u8', 'night', 'Wei C.', 10, 'Interesting apricot and incense. I respect it more than I would wear it.'],
  ['santal-solstice', 4, 'yes', 'u8', 'day', 'Maya R.', 12, ''],
  ['patchouli-aurora', 4, 'maybe', 'u4', 'either', 'Sam D.', 13, 'A very clean patchouli. Blackcurrant at the start is lovely, then it goes quiet.'],
  ['rose-hive', 4, 'yes', 'u8', 'night', 'Nina F.', 14, 'Sweet opening, better after an hour. Two people asked what it was.'],
  ['saffron-sheen', 4, 'maybe', 'u8', 'day', 'Omar H.', 16, 'Citrus and iris more than saffron to my nose, but polished.'],
  ['santal-eclipse', 4, 'yes', 'o8', 'night', 'Rachel T.', 17, 'Lavender at the top surprised me. The base is beautiful.'],
  ['osmanthus-teahouse', 5, 'yes', 'u8', 'either', 'Grace N.', 18, 'I finished this vial first. Soft, a little powdery, never loud.'],
  ['vanilla-quartz', 3, 'no', 'u4', 'day', 'Ben A.', 20, 'Cool idea, a cold vanilla, but it faded fast on me.'],
  ['rose-spark', 5, 'yes', 'u4', 'day', 'Elena V.', 21, ''],
  ['saffron-saddle', 5, 'yes', 'o8', 'night', 'Marcus J.', 23, 'Worn-in jacket. Exactly what the card says.'],
  ['santal-solstice', 5, 'yes', 'u8', 'either', 'Leah G.', 24, 'The one I would buy tomorrow.'],
  ['rose-hive', 3, 'maybe', 'o8', 'night', 'Chris L.', 26, 'Strong. One spray is plenty, two was a mistake.'],
  ['patchouli-aurora', 2, 'no', 'u2', 'day', 'Tom W.', 27, 'Gone within two hours.'],
  ['vanilla-smolder', 5, 'yes', 'o8', 'night', 'Jordan P.', 29, ''],
  ['santal-eclipse', 5, 'yes', 'u8', 'either', 'Omar H.', 31, 'Wore it in the day and it still worked.'],
  ['santal-solstice', 4, 'maybe', 'u4', 'day', 'Hannah B.', 33, ''],
  ['rose-hive', 5, 'yes', 'o8', 'night', 'Leah G.', 35, ''],
  ['santal-solstice', 3, 'maybe', 'u4', 'day', 'Ben A.', 36, ''],
];
const reviews = SAMPLES.map(([scent, stars, bottle, lasts, wear, name, days, body], i) =>
  ({ id: 'sample-' + i, orderId: 'sample', scent, stars, bottle, lasts, wear, name, body, days, hidden: null }));

/* The test customer: any email works with receipt number TEST. */
const testOrder = {
  orderId: 'demo-order',
  scents: ['rose-hive', 'rose-spark', 'santal-eclipse', 'osmanthus-teahouse', 'saffron-saddle', 'patchouli-aurora'],
};
const ids = [...new Set(SAMPLES.map((s) => s[0]))];
const orders = [testOrder, ...Array.from({ length: 23 }, (_, i) => ({
  orderId: 'sample-order-' + i,
  scents: ids.filter((_, n) => (n * 7 + i * 5) % 11 < 6),
}))];

export const demoDb = {
  async saveOrder(o) { orders.push(o); },
  async findOrder(receipt) { return receipt === 'TEST' ? { ...testOrder, paidAt: ago(20) } : undefined; },
  async allOrders() { return orders; },
  async reviewedScents(orderId) { return reviews.filter((r) => r.orderId === orderId).map((r) => r.scent); },
  async addReviews(rows) { reviews.unshift(...rows.map((r) => ({ ...r, hidden: null })).reverse()); },
  async allReviews() { return reviews.map(({ days, ...r }) => (days ? { ...r, createdAt: ago(days) } : r)); },
  async setHidden(id, reason) { const r = reviews.find((x) => x.id === id); if (r) r.hidden = reason; },
};
