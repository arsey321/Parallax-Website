/* Discovery set: choose six scents, then hand over to Square to pay.
   Stock and price come from the store API (worker/), which checks
   everything again at checkout. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SAVED = 'parallax-set';
  const vialTemplate = $('tileTemplate').content.querySelector('.vial');

  let store = null;         // last answer from /api/scents
  let picks = [];           // scent ids, in the order chosen
  let notice = '';          // one-off message, shown until the next choice
  let paying = false;

  const nameOf = (id) => store.scents.find((s) => s.id === id).name;
  const listNames = (ids) => ids.map(nameOf).join(' and ');

  try { picks = JSON.parse(sessionStorage.getItem(SAVED)) || []; } catch (_) { /* start empty */ }

  function save() {
    try { sessionStorage.setItem(SAVED, JSON.stringify(picks)); } catch (_) { /* not essential */ }
  }

  async function refresh() {
    try {
      const res = await fetch('/api/scents');
      if (!res.ok) throw new Error(res.status);
      store = await res.json();
    } catch (_) {
      if (!store) $('closed').hidden = false;   // keep the page usable if only a refresh failed
      return;
    }
    if (!$('grid').children.length) build();
    dropUnavailable();
    render();
  }

  /* A chosen scent can sell out while someone is still deciding. */
  function dropUnavailable() {
    const ok = (id) => store.scents.some((s) => s.id === id && s.status === 'available');
    const gone = picks.filter((id) => !ok(id) && store.scents.some((s) => s.id === id));
    picks = picks.filter(ok);
    if (gone.length) notice = `${listNames(gone)} just sold out. Choose ${gone.length === 1 ? 'another' : 'others'}.`;
    save();
  }

  function build() {
    const price = (store.price / 100).toLocaleString('en-US', {
      style: 'currency', currency: 'USD', minimumFractionDigits: store.price % 100 ? 2 : 0,
    });
    $('testBanner').hidden = !store.test;
    $('heroPrice').textContent = `${price}, shipping included.`;
    $('price').textContent = price;
    $('pay').textContent = `Checkout · ${price}`;

    for (const s of store.scents) {
      const tile = $('tileTemplate').content.cloneNode(true).querySelector('.tile');
      tile.classList.add('tile--' + s.reserve);
      tile.dataset.id = s.id;
      tile.querySelector('input').value = s.id;
      tile.querySelector('.tile__name').textContent = s.name;
      tile.querySelector('.tile__feel').textContent = s.feel;
      tile.querySelector('.tile__heart').textContent = s.heart;
      if (s.rating && s.rating.count) {
        tile.querySelector('.tile__rating').textContent =
          `${s.rating.average.toFixed(1)} out of 5 · ${s.rating.count} review${s.rating.count === 1 ? '' : 's'}`;
      }
      $('grid').append(tile);
    }
    for (const [code, name] of Object.entries(store.states)) $('state').add(new Option(name, code));
    $('order').hidden = $('tray').hidden = false;

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([e]) => $('tray').classList.toggle('is-away', e.isIntersecting), { threshold: 0.25 })
        .observe($('order'));
    }
  }

  function render() {
    const left = store.setSize - picks.length;

    for (const s of store.scents) {
      const tile = $('grid').querySelector(`[data-id="${s.id}"]`);
      const input = tile.querySelector('input');
      const open = s.status === 'available';
      input.checked = picks.includes(s.id);
      input.disabled = !open || (left === 0 && !input.checked);
      tile.classList.toggle('is-off', !open);
      tile.classList.toggle('is-sold', s.status === 'sold-out');
      tile.querySelector('.tile__status').textContent =
        { 'sold-out': 'Sold out', 'coming-soon': 'Coming soon' }[s.status] || '';
    }

    $('slots').replaceChildren(...Array.from({ length: store.setSize }, (_, i) => {
      const slot = document.createElement('span');
      const vial = vialTemplate.cloneNode(true);
      const scent = store.scents.find((s) => s.id === picks[i]);
      slot.className = 'slot' + (scent ? ' slot--' + scent.reserve : '');
      if (scent) vial.classList.add('is-full');
      slot.append(vial);
      return slot;
    }));

    $('orderList').replaceChildren(...picks.map((id) => {
      const li = document.createElement('li');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', 'Remove ' + nameOf(id));
      remove.addEventListener('click', () => toggle(id));
      li.append(nameOf(id), remove);
      return li;
    }));
    if (left) {
      const li = document.createElement('li');
      li.className = 'is-empty';
      li.textContent = left === store.setSize ? 'Choose six scents above.' : `${left} more to choose.`;
      $('orderList').append(li);
    }

    $('status').textContent = notice ||
      (left === store.setSize ? 'Choose six scents' : left ? `Choose ${left} more` : "That's your six");
    $('mix').textContent = [['umbra', 'Umbra'], ['lucent', 'Lucent']]
      .map(([reserve, label]) => [picks.filter((id) => store.scents.find((s) => s.id === id).reserve === reserve).length, label])
      .filter(([n]) => n).map(([n, label]) => `${n} ${label}`).join(', ');
    $('trayGo').hidden = left > 0;
    $('pay').disabled = left > 0 || paying;
  }

  function toggle(id) {
    picks = picks.includes(id) ? picks.filter((p) => p !== id) : picks.concat(id).slice(0, store.setSize);
    notice = '';
    $('error').textContent = '';
    save();
    render();
  }

  $('grid').addEventListener('change', (e) => toggle(e.target.value));

  $('state').addEventListener('change', () => { $('error').textContent = ''; });

  $('setForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (paying || picks.length !== store.setSize) return;
    if (!$('state').value) {
      $('error').textContent = 'Choose the state you want this shipped to.';
      $('state').focus();
      return;
    }
    paying = true;
    $('error').textContent = '';
    render();
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ picks, state: $('state').value }),
      });
      const data = await res.json();
      if (res.ok) { location.assign(data.url); return; }   // stay disabled while Square loads
      paying = false;
      if (data.gone) {
        await refresh();
        $('error').textContent = notice;
      } else {
        $('error').textContent = data.error;
      }
    } catch (_) {
      $('error').textContent = "We couldn't reach the checkout. Please try again.";
    }
    paying = false;
    render();
  });

  /* Coming back to the tab, or back from Square's page, rechecks stock. */
  document.addEventListener('visibilitychange', () => { if (!document.hidden && store) refresh(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) { paying = false; refresh(); } });

  refresh();
})();
