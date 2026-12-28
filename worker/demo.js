/* Demo mode: made-up stock and price, no Square, no money.
   Stock lives in memory and resets whenever the Worker restarts. */
import { demoDb } from './demo-reviews.js';

export const DEMO_PRICE = 3800;

const stock = {
  'rose-hive': 14, 'rose-spark': 9,
  'santal-eclipse': 11, 'santal-solstice': 6,
  'osmanthus-lacquer': 8, 'osmanthus-teahouse': 12,
  'saffron-saddle': 5, 'saffron-sheen': 2,   // 2 left: held back by the cutoff
  'vanilla-smolder': 3,                      // sells out after one test order
  'vanilla-quartz': 0,
  'patchouli-aurora': 7,
};

export const demoStore = {
  async load() {
    return { price: DEMO_PRICE, counts: { ...stock } };
  },
  async checkout({ picks, origin }) {
    picks.forEach((id) => { stock[id] -= 1; });
    await demoDb.saveOrder({ orderId: crypto.randomUUID(), scents: picks });
    return origin + '/discovery-set-thanks.html?test=1';
  },
};
