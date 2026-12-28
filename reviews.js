/* Reviews page: choose a scent, see the totals, read what buyers wrote. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const PAGE = 8;
  let data = null;
  let scent = 'all';
  let stars = 0;            // 0 = every rating
  let shown = PAGE;

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  function starRow(value) {
    const s = el('span', 'stars', '★★★★★');
    s.style.setProperty('--v', value);
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', `${value} out of 5 stars`);
    return s;
  }
  function bar(tag, label, n, total, wide) {
    const row = el(tag, 'rv-bar' + (wide ? ' rv-bar--wide' : ''));
    const track = el('i');
    track.style.setProperty('--p', total ? n / total * 100 : 0);
    row.append(el('span', '', label), track, el('span', '', n));
    return row;
  }

  function choose(id) {
    scent = id; stars = 0; shown = PAGE;
    render();
    const top = $('reviewsBody').getBoundingClientRect().top;
    if (top > innerHeight * 0.6) $('reviewsBody').scrollIntoView();
  }

  function build() {
    const all = data.summary.all;
    $('testBanner').hidden = !data.sample;
    $('allScents').append(el('span', '', 'All scents'), el('span', '', all.count ? `${all.average.toFixed(1)} out of 5 · ${plural(all.count, 'review')}` : 'No reviews yet'));
    $('allScents').addEventListener('click', () => choose('all'));
    for (const [id, { name, reserve }] of Object.entries(data.names)) {
      const { average, count } = data.summary[id];
      const b = el('button', 'rv-scent rv-scent--' + reserve);
      b.type = 'button';
      b.dataset.id = id;
      b.disabled = !count;
      const score = el('span', 'rv-scent__score');
      if (count) score.append(starRow(average), el('b', '', average.toFixed(1)), plural(count, 'review'));
      else score.append('No reviews yet');
      b.append(el('span', 'rv-scent__name', name), score);
      b.addEventListener('click', () => choose(id));
      $('scentGrid').append(b);
    }
    $('reviewsBody').hidden = false;
  }

  function render() {
    const s = data.summary[scent];
    $('allScents').setAttribute('aria-pressed', scent === 'all');
    for (const b of $('scentGrid').children) b.setAttribute('aria-pressed', b.dataset.id === scent);

    $('summaryTitle').textContent = scent === 'all' ? 'All scents' : data.names[scent].name;
    $('summaryAverage').textContent = s.count ? s.average.toFixed(1) : '';
    $('summaryStars').replaceChildren(...(s.count ? [starRow(s.average)] : []));
    $('summaryCount').textContent = s.count ? plural(s.count, 'review') : '';

    $('starBars').replaceChildren(...(s.count ? s.stars.map((n, i) => {
      const value = 5 - i;
      const b = bar('button', plural(value, 'star'), n, s.count);
      b.type = 'button';
      b.disabled = !n;
      b.setAttribute('aria-pressed', stars === value);
      b.lastChild.append(el('span', 'visually-hidden', n === 1 ? ' review' : ' reviews'));
      b.addEventListener('click', () => { stars = stars === value ? 0 : value; shown = PAGE; render(); });
      return b;
    }) : []));

    const answers = [];
    if (s.count) {
      const buy = el('p', 'rv-summary__buy');
      buy.append(el('strong', '', `${s.bottle.yes} of ${s.count}`), ' would buy a full 30 mL bottle');
      answers.push(buy);
      for (const [key, title] of [['lasts', 'How long it lasted on skin'], ['wear', 'When they would wear it']]) {
        const total = Object.values(s[key]).reduce((a, b) => a + b, 0);
        if (!total) continue;
        answers.push(el('h3', '', title));
        for (const [o, label] of Object.entries(data.questions[key].options)) answers.push(bar('div', label, s[key][o], total, true));
      }
    }
    $('answers').replaceChildren(...answers);

    const order = { new: (a, b) => b.createdAt.localeCompare(a.createdAt), high: (a, b) => b.stars - a.stars, low: (a, b) => a.stars - b.stars };
    const list = data.reviews
      .filter((r) => (scent === 'all' || r.scent === scent) && (!stars || r.stars === stars))
      .sort(order[$('sort').value]);
    $('feedStatus').textContent = !s.count ? '' : stars ? `${plural(list.length, 'review')} with ${plural(stars, 'star')}` : plural(list.length, 'review');
    $('feed').replaceChildren(...(list.length ? list.slice(0, shown).map(item) : [
      el('p', 'rv-empty', 'No reviews yet. Only buyers can write them, so the first ones will appear once discovery sets have arrived.'),
    ]));
    $('more').hidden = list.length <= shown;
  }

  function item(r) {
    const box = el('article', 'rv-item');
    const top = el('div', 'rv-item__top');
    top.append(el('h3', 'rv-item__scent', data.names[r.scent].name), starRow(r.stars));
    box.append(top);
    if (r.body) box.append(el('p', 'rv-item__text', r.body));
    const q = data.questions;
    box.append(el('p', 'rv-item__facts', [
      { yes: 'Would buy a full bottle', maybe: 'Might buy a full bottle', no: "Wouldn't buy a full bottle" }[r.bottle],
      r.lasts && 'Lasted ' + q.lasts.options[r.lasts].toLowerCase(),
      r.wear && { day: 'For day', either: 'For day or night', night: 'For night' }[r.wear],
    ].filter(Boolean).join(' · ')));
    const who = el('p', 'rv-item__who');
    const when = new Date(r.createdAt).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    who.append(el('b', '', r.name), ` · ${data.sample ? 'Sample review' : 'Verified buyer'} · ${when}`);
    box.append(who);
    return box;
  }

  $('sort').addEventListener('change', () => { shown = PAGE; render(); });
  $('more').addEventListener('click', () => { shown += PAGE; render(); });

  fetch('/api/reviews')
    .then((res) => { if (!res.ok) throw new Error(res.status); return res.json(); })
    .then((d) => { data = d; build(); render(); })
    .catch(() => { $('reviewsClosed').hidden = false; });
})();
