/* Write a review: match the receipt, then rate the scents in that order. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const DRAFT = 'parallax-review-draft';
  let buyer = null;
  let names = {};

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  async function send(path, body) {
    try {
      const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return await res.json();
    } catch (_) {
      return { error: "We couldn't reach the site. Please try again." };
    }
  }

  function radios(cls, name, legend, options, showLegend) {
    const set = el('fieldset');
    set.append(el('legend', showLegend ? '' : 'visually-hidden', legend));
    const row = el('div', cls);
    for (const [value, label, spoken] of options) {
      const l = el('label');
      const i = el('input', 'visually-hidden');
      Object.assign(i, { type: 'radio', name, value });
      if (spoken) i.setAttribute('aria-label', spoken);
      l.append(i, label);
      row.append(l);
    }
    set.append(row);
    return set;
  }

  function card({ id, done }, questions) {
    const box = el('section', 'rf-card');
    const top = el('div', 'rf-card__top');
    top.append(el('h2', 'display', names[id].name));
    box.append(top);
    if (done) { top.append(el('p', 'rf-card__done', 'You reviewed this one')); return box; }
    box.dataset.scent = id;
    top.append(radios('rf-stars', id + '-stars', `Rate ${names[id].name}`,
      [1, 2, 3, 4, 5].map((n) => [n, '★', `${n} star${n === 1 ? '' : 's'}`])));

    const more = el('div', 'rf-more');
    more.hidden = true;
    for (const [key, q] of Object.entries(questions)) {
      more.append(radios('rf-chips', `${id}-${key}`, q.label + (q.required ? '' : ' (optional)'), Object.entries(q.options), true));
    }
    const text = el('div');
    const label = el('label', '', 'What did you smell, and when? (optional)');
    const area = el('textarea');
    Object.assign(area, { id: id + '-body', name: id + '-body', maxLength: 1000 });
    label.htmlFor = area.id;
    text.append(label, area);
    more.append(text);
    box.append(more);
    return box;
  }

  const rated = () => {
    const f = new FormData($('rateForm'));
    return [...document.querySelectorAll('.rf-card[data-scent]')].map((c) => c.dataset.scent)
      .filter((id) => f.get(id + '-stars'))
      .map((id) => ({ scent: id, stars: Number(f.get(id + '-stars')), bottle: f.get(id + '-bottle'), lasts: f.get(id + '-lasts'), wear: f.get(id + '-wear'), body: f.get(id + '-body') }));
  };

  function update() {
    for (const c of document.querySelectorAll('.rf-card[data-scent]')) {
      c.querySelector('.rf-more').hidden = !c.querySelector('.rf-stars :checked');
    }
    const n = rated().length;
    $('post').disabled = !n;
    $('post').textContent = n > 1 ? `Post ${n} reviews` : 'Post review';
  }

  /* Six reviews is a lot to lose to a stray tap, so keep a draft in this tab. */
  function saveDraft() {
    try { sessionStorage.setItem(DRAFT, JSON.stringify({ receipt: buyer.receipt, fields: [...new FormData($('rateForm'))] })); } catch (_) { /* not essential */ }
  }
  function restoreDraft() {
    try {
      const d = JSON.parse(sessionStorage.getItem(DRAFT));
      if (!d || d.receipt !== buyer.receipt) return;
      for (const [name, value] of d.fields) {
        const field = $('rateForm').elements[name];
        if (field) field.value = value;
      }
    } catch (_) { /* start fresh */ }
  }

  $('findForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('findError').textContent = '';
    buyer = { email: $('email').value, receipt: $('receipt').value.replace(/[#\s]/g, '').toUpperCase() };
    const found = await send('/api/reviews/find', buyer);
    if (found.error) { $('findError').textContent = found.error; return; }
    names = found.names;
    $('findForm').hidden = true;
    if (found.scents.every((s) => s.done)) {
      $('formTitle').textContent = 'All done';
      $('postedText').textContent = "You've reviewed every scent in this order. Thank you.";
      $('posted').hidden = false;
      return;
    }
    $('formTitle').textContent = 'Your six scents';
    $('cards').replaceChildren(...found.scents.map((s) => card(s, found.questions)));
    $('rateForm').hidden = false;
    restoreDraft();
    update();
    scrollTo(0, 0);
  });

  $('rateForm').addEventListener('input', () => { $('rateError').textContent = ''; update(); saveDraft(); });

  $('rateForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const reviews = rated();
    const missing = reviews.find((r) => !r.bottle);
    if (missing) {
      $('rateError').textContent = `Tell us if you'd buy a full bottle of ${names[missing.scent].name}.`;
      document.querySelector(`[name="${missing.scent}-bottle"]`).focus();
      return;
    }
    if (!$('name').value.trim()) { $('rateError').textContent = 'Add the name to show with your reviews.'; $('name').focus(); return; }
    $('post').disabled = true;
    const out = await send('/api/reviews', { ...buyer, name: $('name').value, reviews });
    if (out.error) { $('rateError').textContent = out.error; $('post').disabled = false; return; }
    try { sessionStorage.removeItem(DRAFT); } catch (_) { /* fine */ }
    $('rateForm').hidden = true;
    $('formTitle').textContent = 'Thank you';
    $('postedText').textContent = `${out.posted === 1 ? 'Your review is' : `Your ${out.posted} reviews are`} posted.`;
    $('posted').hidden = false;
    scrollTo(0, 0);
  });

  fetch('/api/reviews').then((r) => r.json()).then((d) => { $('testBanner').hidden = !d.sample; }).catch(() => {});
})();
