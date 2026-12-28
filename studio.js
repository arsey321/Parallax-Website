/* Owner view: which scents to make in 30 mL, and review moderation. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const KEY = 'parallax-studio-key';
  const ENOUGH = 5;          // fewer answers than this is not worth a conclusion
  let key = '';
  let data = null;
  try { key = sessionStorage.getItem(KEY) || ''; } catch (_) { /* ask each time */ }

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const api = (path, body) => fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });

  async function load() {
    const res = await api('/api/studio').catch(() => null);
    if (!res || !res.ok) {
      $('keyForm').hidden = false;
      $('studio').hidden = true;
      if (key || (res && res.status !== 401)) $('keyError').textContent = res ? (await res.json()).error : "Couldn't reach the site.";
      return;
    }
    data = await res.json();
    $('testBanner').hidden = !data.sample;
    $('keyForm').hidden = true;
    $('studio').hidden = false;
    render();
  }

  const share = (s) => Math.round(s.bottle.yes / s.count * 100);

  function render() {
    const rank = $('rank').value;
    const value = (s) => (rank === 'yes' ? s.bottle.yes : s[rank] || 0);
    const rows = [...data.scents].sort((a, b) => value(b) - value(a) || b.count - a.count || b.chosen - a.chosen);
    const names = data.names;
    const most = Math.max(...data.scents.map((s) => s.count));
    const total = data.scents.reduce((n, s) => n + s.count, 0);

    const solid = data.scents.filter((s) => s.count >= ENOUGH && s.bottle.yes);
    const best = Math.max(0, ...solid.map((s) => s.bottle.yes));
    const leaders = solid.filter((s) => s.bottle.yes === best).map((s) => names[s.id].name);
    $('finding').textContent = !leaders.length ? 'Too early to pick a 30\u00a0mL'
      : leaders.length === 1 ? `${leaders[0]} leads for 30\u00a0mL so far`
        : `${leaders.slice(0, -1).join(', ')} and ${leaders.at(-1)} lead for 30\u00a0mL so far`;
    $('basis').textContent = leaders.length
      ? `${best} buyers${leaders.length > 1 ? ' each' : ''} said they would buy a full bottle. Based on ${total} reviews and ${data.sets} discovery sets sold.`
      : `No scent has ${ENOUGH} reviews yet. So far: ${total} reviews and ${data.sets} discovery sets sold.`;

    $('demand').replaceChildren(...rows.map((s) => {
      const tr = el('tr');
      const th = el('th', '', names[s.id].name);
      th.scope = 'row';
      const want = el('td');
      if (s.count) {
        const split = el('div', 'st__split');
        split.setAttribute('aria-hidden', 'true');
        split.style.width = s.count / most * 100 + '%';
        for (const k of ['yes', 'maybe', 'no']) {
          if (!s.bottle[k]) continue;
          const part = el('i', 'is-' + k);
          part.style.setProperty('--n', s.bottle[k]);
          split.append(part);
        }
        want.append(split, el('small', '', `${s.bottle.yes} yes, ${s.bottle.maybe} maybe, ${s.bottle.no} no` +
          (s.count >= ENOUGH ? ` · ${share(s)}% yes` : ' · too few to judge')));
      } else {
        want.append(el('small', '', 'No reviews yet'));
      }
      const cell = (text, label) => { const td = el('td', '', text); td.dataset.label = label; return td; };
      tr.append(th, want, cell(s.count, s.count === 1 ? 'review' : 'reviews'),
        cell(s.count ? s.average.toFixed(1) : '–', 'rating'), cell(s.chosen, s.chosen === 1 ? 'set' : 'sets'));
      return tr;
    }));

    $('moderate').replaceChildren(...data.reviews.map((r) => {
      const box = el('article', 'rv-item st__review' + (r.hidden ? ' is-hidden' : ''));
      const top = el('div', 'rv-item__top');
      top.append(el('h3', 'rv-item__scent', names[r.scent].name), el('span', '', `${r.stars} out of 5`));
      box.append(top);
      if (r.body) box.append(el('p', 'rv-item__text', r.body));
      box.append(el('p', 'rv-item__facts', `${r.name} · 30 mL: ${data.questions.bottle.options[r.bottle].toLowerCase()} · ${new Date(r.createdAt).toLocaleDateString('en-US', { dateStyle: 'medium' })}`));
      const label = el('label', '', 'Status');
      const pick = el('select');
      pick.add(new Option('Shown on the site', ''));
      for (const reason of data.reasons) pick.add(new Option('Hidden: ' + reason.toLowerCase(), reason));
      pick.value = r.hidden || '';
      pick.addEventListener('change', async () => {
        pick.disabled = true;
        await api('/api/studio/hide', { id: r.id, reason: pick.value || null }).catch(() => {});
        await load();      // show what was actually saved
      });
      label.append(pick);
      box.append(label);
      return box;
    }));
    if (!data.reviews.length) $('moderate').append(el('p', 'rv-empty', 'No reviews yet.'));
  }

  $('rank').addEventListener('change', render);
  $('keyForm').addEventListener('submit', (e) => {
    e.preventDefault();
    key = $('key').value;
    try { sessionStorage.setItem(KEY, key); } catch (_) { /* fine */ }
    $('keyError').textContent = '';
    load();
  });
  load();
})();
