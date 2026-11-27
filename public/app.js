// Family Finance — dashboard (Design A). Plain JS, no build.
(function () {
  const { esc, api, aed } = FF;
  const $app = document.getElementById('app');
  const COLORS = ['var(--teal)', 'var(--blue)', 'var(--amber)', 'var(--violet)', 'var(--rose)', 'var(--tealSoft)', 'var(--slate)'];
  const UNC = 'Uncategorized';
  const S = { me: null, data: null, period: null, f: 'spend', open: null, draft: null, showN: 15, loading: false, offline: false, saving: false };
  const has = (s) => S.data && S.data.sections.indexOf(s) !== -1;
  const catLabel = (c) => (c === UNC ? 'Uncategorised' : c);

  // ---------- loading ----------
  async function start() {
    try {
      S.me = await api('/api/me');
      if (S.me.theme && S.me.theme !== FF.theme) FF.setTheme(S.me.theme, false);
    } catch (e) { return fail(e); }
    load(false);
  }

  async function load(fresh) {
    if (S.loading) return;
    S.loading = true;
    if (S.data) render(); else skeleton();
    try {
      const d = await api('/api/data' + (fresh ? '?fresh=1' : ''));
      S.offline = !!d._cached;
      S.data = d;
      if (!S.period || !d.periods.some((p) => p.key === S.period)) S.period = d.periods[0] && d.periods[0].key;
    } catch (e) {
      S.loading = false;
      if (S.data && e.code === 'offline') { S.offline = true; render(); return; }
      return fail(e);
    }
    S.loading = false;
    render();
  }

  function fail(e) {
    if (e.code === 'noaccess') {
      FF.screen($app, 'No access', `<b>${esc((e.data && e.data.email) || 'This email')}</b> is not on the family list yet. Ask Raju to add you.`);
    } else if (e.code === 'signin') {
      FF.screen($app, 'Please sign in again', 'Your session has ended.', '<button class="btn primary" onclick="location.reload()">Sign in</button>');
    } else if (e.code === 'offline') {
      FF.screen($app, 'You are offline', 'Connect to the internet and try again.', '<button class="btn primary" onclick="location.reload()">Try again</button>');
    } else {
      FF.screen($app, 'Something went wrong', esc(e.message || 'Error'), '<button class="btn primary" onclick="location.reload()">Try again</button>');
    }
  }

  function skeleton() {
    $app.innerHTML = `<div class="wrap">${header()}<div class="tiles">${'<div class="skel"></div>'.repeat(4)}</div><div class="skel" style="height:260px"></div><div class="skel" style="height:320px"></div></div>`;
  }

  // ---------- pieces ----------
  function header() {
    const d = S.data;
    const per = d ? d.periods.find((p) => p.key === S.period) : null;
    const opts = d ? d.periods.map((p) => `<option value="${esc(p.key)}"${p.key === S.period ? ' selected' : ''}>${esc(p.label.replace(/^💰 /, ''))}</option>`).join('') : '';
    const kind = d && d.hasSalary ? 'Salary cycle' : 'Month';
    return `<div class="ptr" id="ptr">Release to refresh</div>
    <header>
      <div class="brand"><div class="logo" aria-hidden="true">FF</div>
        <div style="min-width:0"><div class="title">Family Finance</div>
        <div class="sub">${per ? esc(kind + ' · ' + per.label.replace(/^💰 /, '')) : 'Loading…'}</div></div></div>
      <div class="tools">
        ${d ? `<label class="sr" style="position:absolute;left:-9999px" for="per">Period</label><select id="per" class="btn">${opts}</select>` : ''}
        <button class="btn primary" id="refresh"${S.loading ? ' disabled' : ''}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"></path><path d="M21 3v5h-5"></path></svg>${S.loading ? 'Refreshing…' : 'Refresh'}</button>
        <button class="btn" data-theme-btn id="theme"></button>
        ${S.me && S.me.india ? '<a class="btn" href="/india">India</a>' : ''}${S.me && S.me.role === 'admin' ? '<a class="btn" href="/admin">Admin</a>' : ''}
        <div class="upd" id="upd">${d ? 'Updated ' + esc(FF.ago(d.updated)) : ''}</div>
      </div>
    </header>
    ${S.offline ? '<div class="banner info">Offline — showing the last data loaded.</div>' : ''}`;
  }

  function cur() { return (S.data.per && S.data.per[S.period]) || {}; }
  function prevKey() { const i = S.data.periods.findIndex((p) => p.key === S.period); return S.data.periods[i + 1] ? S.data.periods[i + 1].key : null; }

  function tiles() {
    if (!has('tiles')) return '';
    const a = cur(), pk = prevKey(), pa = pk ? S.data.per[pk] || {} : null;
    let chg = 'no earlier cycle';
    if (pa && pa.spent) { const c = (a.spent - pa.spent) / pa.spent; chg = (c >= 0 ? '▲ ' : '▼ ') + Math.round(Math.abs(c) * 100) + '% vs last cycle'; }
    const T = [
      ['spend', 'Total spent', a.spent, chg, 'var(--teal)'],
      ['fixed', 'Fixed costs', a.fixed, 'Rent, utilities, school…', 'var(--blue)'],
      ['grand', 'Grand total', a.grand, 'Spent + fixed', 'var(--text)'],
      ['dep', 'Deposits', a.dep, 'Salary + transfers in', 'var(--amber)'],
    ];
    return `<div class="tiles">${T.map((t) => `<button class="tile" data-f="${t[0]}" aria-pressed="${S.f === t[0]}" style="--c:${t[4]}">
      <span class="l">${t[1]}</span><span class="v">${aed(t[2])}</span><span class="s">${esc(t[3])}</span></button>`).join('')}</div>`;
  }

  function categories() {
    if (!has('categories')) return '';
    const by = cur().byCat || {};
    let list = Object.keys(by).filter((k) => by[k] > 0.005).sort((x, y) => by[y] - by[x]);
    const tot = list.reduce((s, k) => s + by[k], 0);
    let rows = list.slice(0, 6).map((k) => [catLabel(k), by[k]]);
    if (list.length > 6) rows.push(['Other', list.slice(6).reduce((s, k) => s + by[k], 0)]);
    let acc = 0;
    const stops = rows.map((r, i) => { const a = acc; acc += (r[1] / tot) * 100; return `${COLORS[i % COLORS.length]} ${a.toFixed(2)}% ${acc.toFixed(2)}%`; });
    const bg = tot > 0 ? `conic-gradient(${stops.join(',')})` : 'var(--line)';
    return `<section class="card wide"><h2>Spending by category</h2>
      <div class="donutwrap"><div class="donut" role="img" aria-label="Spending by category" style="background:${bg}"><div class="hole"><small>TOTAL SPENT</small><b>${aed(tot)}</b></div></div>
      <div class="legend">${rows.length ? rows.map((r, i) => `<div class="lg"><i style="background:${COLORS[i % COLORS.length]}"></i><span>${esc(r[0])}</span><em>${tot ? Math.round((r[1] / tot) * 100) : 0}%</em><b>${aed(r[1])}</b></div>`).join('') : '<div class="note">No spending in this cycle yet.</div>'}</div></div></section>`;
  }

  function shortLabel(p) {
    const d = new Date(p.key + 'T12:00:00+04:00');
    return d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'Asia/Dubai' });
  }

  function trend() {
    if (!has('trend')) return '';
    const ps = S.data.periods.slice(0, 6).reverse();
    const vals = ps.map((p) => (S.data.per[p.key] || {}).grand || 0);
    const max = Math.max(1, ...vals);
    const g = cur().byGroup || {};
    const k = (n) => (n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : aed(n));
    return `<section class="card wide"><h2>Grand total — last ${ps.length} cycle${ps.length === 1 ? '' : 's'}</h2>
      <div class="bars" role="img" aria-label="Grand total per cycle">${ps.map((p, i) => `<div class="bar${p.key === S.period ? ' on' : ''}"><div class="bv">${k(vals[i])}</div><div class="b" style="height:${Math.max(4, Math.round((vals[i] / max) * 140))}px"></div><div class="bl">${esc(shortLabel(p))}</div></div>`).join('')}</div>
      <div class="note">Spent by card: <b>Credit ${aed(g.credit)}</b> · <b>Debit ${aed(g.debit)}</b> · <b>Tabby ${aed(g.tabby)}</b>${g.cash ? ` · <b>Cash ${aed(g.cash)}</b>` : ''}</div></section>`;
  }

  function cards() {
    if (!has('cards')) return '';
    const L = S.data.cards || [];
    return `<section class="card"><h2>Credit cards</h2>${L.length ? L.map((c) => {
      const pct = c.limit && c.used != null ? Math.min(100, Math.round((c.used / c.limit) * 100)) : 0;
      const owed = c.owed != null ? c.owed : c.used;
      const bits = [c.owed != null ? 'Still owed' : 'Used'];
      if (c.limit) bits.push('limit ' + aed(c.limit));
      if (c.due && c.owed > 0) bits.push('due ' + FF.day(c.due));
      if (c.owed === 0) bits.push('paid ✓');
      return `<div class="cc"><div class="t"><span>${esc(c.name)}</span><b>${owed == null ? '—' : aed(owed)}</b></div>
        <div class="meter"><div style="width:${pct}%"></div></div><div class="small">${esc(bits.join(' · '))}</div></div>`;
    }).join('') : '<div class="note">No credit cards yet.</div>'}</section>`;
  }

  function deposits() {
    if (!has('deposits') && !has('debit')) return '';
    const out = [];
    if (has('deposits')) {
      const di = cur().depItems || {};
      Object.keys(di).forEach((n) => {
        const x = di[n];
        out.push(`<div class="pill"><span>${esc(n)}<span class="small" style="display:block">${x.n > 1 ? x.n + ' this cycle' : esc(FF.day(x.last))}</span></span><b style="color:var(--teal)">+${aed(x.amt)}</b></div>`);
      });
      if (!out.length) out.push('<div class="note">No deposits in this cycle.</div>');
    }
    if (has('debit')) (S.data.debit || []).forEach((b) => {
      out.push(`<div class="pill"><span>${esc(b.name)}<span class="small" style="display:block">Balance${b.time ? ' · ' + esc(FF.day(b.time)) : ''}</span></span><b>${b.balance == null ? '—' : aed(b.balance)}</b></div>`);
    });
    const t = has('deposits') && has('debit') ? 'Deposits &amp; debit balances' : has('deposits') ? 'Deposits' : 'Debit balances';
    return `<section class="card"><h2>${t}</h2>${out.join('')}</section>`;
  }

  function fixed() {
    if (!has('fixed')) return '';
    const fi = cur().fixedItems || {};
    const L = Object.keys(fi).sort((a, b) => fi[b] - fi[a]);
    return `<section class="card"><h2>Fixed costs</h2>${L.length ? L.map((n) => `<div class="li"><span>${esc(n)}</span><b>${aed(fi[n])}</b></div>`).join('') : '<div class="note">No fixed costs in this cycle.</div>'}
      <div class="tot"><span>TOTAL FIXED</span><span>${aed(cur().fixed)}</span></div></section>`;
  }

  function tabby() {
    if (!has('tabby') || !S.data.tabby) return '';
    const t = S.data.tabby;
    return `<section class="card"><h2>Tabby instalments</h2>
      <div class="pill"><span>Open plans</span><b>${t.open}</b></div>
      <div class="pill"><span>Still to pay</span><b>${aed(t.left)}</b></div>
      <div class="pill"><span>Due next 30 days</span><b style="color:var(--amber)">${aed(t.next30)}</b></div>
      ${t.plans.map((p) => `<div class="li"><span>${esc(p.merchant)}<span class="small" style="display:block">${p.paid} of ${p.n} paid${p.next ? ' · next ' + esc(FF.day(p.next)) : ''}</span></span><b>${aed(p.left)}</b></div>`).join('')}</section>`;
  }

  function suggestions() {
    if (!has('suggestions') || !S.data.suggestions) return '';
    const s = S.data.suggestions;
    const body = s.ready ? (s.tips.length ? `<ul class="tips">${s.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '<div class="note">Nothing to flag right now.</div>')
      : `<div class="note">Tips start after a month of data${s.startsOn ? ' (from ' + esc(FF.day(s.startsOn, true)) + ')' : ''}.</div>`;
    const pr = s.principle ? `<div class="small">“${esc(s.principle[1])}” — ${esc(s.principle[0])}</div>` : '';
    return `<section class="card"><h2>Suggestions</h2>${body}${pr}</section>`;
  }

  // ---------- transactions ----------
  function txList() {
    if (!has('recent') || !S.data.tx) return '';
    const all = S.data.tx.filter((t) => t.p === S.period);
    const unc = all.filter((t) => t.kind === 'spend' && t.c === UNC);
    const titles = { spend: ['Recent spending', 'Deposits not shown · tap a tile to filter'], fixed: ['Fixed cost payments', 'Tap Total spent to go back'],
      grand: ['Spending + fixed costs', 'Deposits not shown'], dep: ['Deposits only', 'Tap Total spent to go back'], unc: ['Needs a category', 'Tap one to fix it · Total spent to go back'] };
    const show = { spend: ['spend'], fixed: ['fixed'], grand: ['spend', 'fixed'], dep: ['dep'] }[S.f];
    const list = S.f === 'unc' ? unc : all.filter((t) => show.indexOf(t.kind) !== -1);
    const [title, hint] = titles[S.f];
    const shown = list.slice(0, S.showN);
    return `<section class="card" style="flex-basis:100%"><div class="txhead"><h2>${title}</h2>
      <span style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">${unc.length && S.f !== 'unc' && S.data.canEdit ? `<button class="unc" id="unc">⚠ ${unc.length} uncategorised</button>` : ''}<span class="note">${hint}</span></span></div>
      <div>${shown.length ? shown.map(txRow).join('') : '<div class="note" style="padding:10px 0">Nothing here for this cycle.</div>'}</div>
      ${list.length > shown.length ? `<button class="btn ghost" id="more" style="align-self:center">Show more (${list.length - shown.length})</button>` : ''}</section>`;
  }

  function txRow(t) {
    const unc = t.c === UNC;
    const color = unc ? 'var(--rose)' : t.kind === 'dep' ? 'var(--amber)' : t.kind === 'fixed' ? 'var(--blue)' : 'var(--text)';
    const sign = t.kind === 'dep' ? '+' : t.a < 0 ? '+' : '−';
    const name = t.m || catLabel(t.c);
    const ini = (name.replace(/[^A-Za-z0-9]/g, '')[0] || '•').toUpperCase();
    const sub = [catLabel(t.c), t.card, FF.day(t.t)].filter(Boolean).join(' · ') + (t.n ? ' · ' + t.n : '');
    const open = S.open === t.k;
    return `<div class="tx"><button class="txb" data-k="${esc(t.k)}" aria-expanded="${open}"${t.ed ? '' : ' disabled'}>
      <span class="ini" style="color:${color}">${esc(ini)}</span>
      <span class="txn"><span class="m">${esc(name)}</span><span class="d" style="${unc ? 'color:var(--roseSoft)' : ''}">${esc(sub)}</span></span>
      <span class="amt" style="color:${color}">${sign}${aed(Math.abs(t.a), 2)}</span>
      ${t.ed ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>' : ''}
    </button>${open ? editor(t) : ''}</div>`;
  }

  function editor(t) {
    const D = S.draft;
    const cats = (S.data.categories || []).slice();
    if (cats.indexOf(t.c) === -1) cats.unshift(t.c);
    const name = t.m || catLabel(t.c);
    return `<div class="edit">
      <div class="lab">CATEGORY</div>
      <div class="chips">${cats.map((c) => `<button class="chip" data-cat="${esc(c)}" aria-pressed="${D.cat === c}">${esc(catLabel(c))}</button>`).join('')}</div>
      <label class="lab" for="note">NOTE</label>
      <input id="note" class="inp" type="text" maxlength="200" placeholder="Optional, e.g. birthday gift" value="${esc(D.note)}">
      ${t.m ? `<label class="chk"><input type="checkbox" id="always"${D.always ? ' checked' : ''}> Always use this category for ${esc(name)}</label>` : ''}
      <div class="small">Amount, date and merchant come from the bank SMS and can't be changed here.</div>
      <div class="acts"><button class="btn ghost" id="cancel">Cancel</button><button class="btn primary" id="save"${S.saving ? ' disabled' : ''}>${S.saving ? 'Saving…' : 'Save to sheet'}</button></div>
    </div>`;
  }

  async function save() {
    const t = S.data.tx.find((x) => x.k === S.open);
    if (!t || S.saving) return;
    const n = document.getElementById('note'), a = document.getElementById('always');
    S.draft.note = n ? n.value : S.draft.note;
    S.draft.always = a ? a.checked : false;
    S.saving = true; render();
    try {
      await api('/api/tx', { body: { k: t.k, category: S.draft.cat, note: S.draft.note, always: S.draft.always } });
      t.c = S.draft.cat; t.n = S.draft.note;
      S.open = null; S.saving = false;
      FF.toast('Saved to the sheet');
      load(true);
    } catch (e) {
      S.saving = false; render();
      FF.toast(e.code === 'offline' ? 'You are offline — not saved' : e.code === 'signin' ? 'Please sign in again' : 'Could not save — try again');
    }
  }

  // ---------- render + events ----------
  function render() {
    const d = S.data;
    if (!d) return skeleton();
    const y = window.scrollY;
    $app.innerHTML = `<div class="wrap">${header()}${tiles()}
      <div class="row">${categories()}${trend()}</div>
      <div class="row">${cards()}${deposits()}${fixed()}</div>
      <div class="row">${tabby()}${suggestions()}</div>
      <div class="row">${txList()}</div>
      <div class="foot">All amounts in AED · data from the Family Finance sheet · ${esc(S.me.email)}</div></div>`;
    FF.applyTheme();
    window.scrollTo(0, y);
  }

  $app.addEventListener('click', (ev) => {
    const el = ev.target.closest('button');
    if (!el) return;
    if (el.id === 'refresh') return load(true);
    if (el.id === 'theme') return FF.toggleTheme();
    if (el.dataset.f) { S.f = el.dataset.f; S.open = null; S.showN = 15; return render(); }
    if (el.id === 'unc') { S.f = 'unc'; S.open = null; return render(); }
    if (el.id === 'more') { S.showN += 30; return render(); }
    if (el.dataset.k !== undefined) {
      const t = S.data.tx.find((x) => x.k === el.dataset.k);
      if (!t || !t.ed) return;
      S.open = S.open === t.k ? null : t.k;
      S.draft = { cat: t.c, note: t.n || '', always: true };
      return render();
    }
    if (el.dataset.cat !== undefined) {
      const n = document.getElementById('note'), a = document.getElementById('always');
      if (n) S.draft.note = n.value;
      if (a) S.draft.always = a.checked;
      S.draft.cat = el.dataset.cat;
      return render();
    }
    if (el.id === 'cancel') { S.open = null; return render(); }
    if (el.id === 'save') return save();
  });
  $app.addEventListener('change', (ev) => {
    if (ev.target.id === 'per') { S.period = ev.target.value; S.open = null; S.showN = 15; if (S.f === 'unc') S.f = 'spend'; render(); }
  });

  // Pull to refresh (touch, at the top of the page).
  let y0 = null, pulled = 0;
  window.addEventListener('touchstart', (e) => { y0 = window.scrollY <= 0 && !S.loading ? e.touches[0].clientY : null; pulled = 0; }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    pulled = Math.max(0, Math.min(90, e.touches[0].clientY - y0));
    const p = document.getElementById('ptr');
    if (p) { p.style.height = pulled * 0.6 + 'px'; p.textContent = pulled > 70 ? 'Release to refresh' : 'Pull to refresh'; }
  }, { passive: true });
  window.addEventListener('touchend', () => {
    const p = document.getElementById('ptr');
    if (p) p.style.height = '0';
    if (y0 != null && pulled > 70) load(true);
    y0 = null;
  });

  setInterval(() => { const u = document.getElementById('upd'); if (u && S.data) u.textContent = 'Updated ' + FF.ago(S.data.updated); }, 30000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && S.data && Date.now() - new Date(S.data.updated).getTime() > 10 * 60000) load(false);
  });

  start();
})();
