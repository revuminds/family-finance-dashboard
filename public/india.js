// Family Finance — India Summary (fixed admin only). Mirrors the 'India Summary' tab.
(function () {
  const { esc, api } = FF;
  const $app = document.getElementById('app');
  const COLORS = ['var(--teal)', 'var(--blue)', 'var(--amber)', 'var(--violet)', 'var(--rose)', 'var(--tealSoft)', 'var(--slate)'];
  let D = null, loading = false;
  const isNum = (v) => /^[-−(]?\s*(₹|AED|Rs\.?)?\s*[\d,]+(\.\d+)?\)?%?$/.test(String(v).trim()) && /\d/.test(v);
  const num = (v) => Number(String(v).replace(/[^\d.\-]/g, '')) || 0;

  async function start() {
    try {
      const me = await api('/api/me');
      if (me.theme && me.theme !== FF.theme) FF.setTheme(me.theme, false);
      if (!me.india) return FF.screen($app, 'Not available', 'This page is only for the family admin.', '<a class="btn primary" href="/">Back to dashboard</a>');
      await load(false);
    } catch (e) { fail(e); }
  }
  async function load(fresh) {
    if (loading) return; loading = true; if (D) render();
    try { D = await api('/api/india' + (fresh ? '?fresh=1' : '')); } catch (e) { loading = false; return D && e.code === 'offline' ? render() : fail(e); }
    loading = false; render();
  }
  function fail(e) {
    if (e.code === 'signin') return FF.screen($app, 'Please sign in again', 'Your session has ended.', '<button class="btn primary" onclick="location.reload()">Sign in</button>');
    if (e.code === 'noindia') return FF.screen($app, 'No India Summary yet', 'Run 🇮🇳 India → Set up / upgrade India Data in the sheet first.', '<a class="btn primary" href="/">Back</a>');
    FF.screen($app, 'Something went wrong', esc(e.message || 'Error'), '<button class="btn primary" onclick="location.reload()">Try again</button>');
  }

  function donut(b) {
    // Section 1: category × "This month" → doughnut.
    const rows = b.rows.filter((r) => r[0] && !/^total/i.test(r[0]) && num(r[1]) > 0).map((r) => [r[0], num(r[1])]).sort((a, c) => c[1] - a[1]);
    if (!rows.length) return '';
    let top = rows.slice(0, 6); if (rows.length > 6) top.push(['Other', rows.slice(6).reduce((s, r) => s + r[1], 0)]);
    const tot = top.reduce((s, r) => s + r[1], 0); let acc = 0;
    const stops = top.map((r, i) => { const a = acc; acc += (r[1] / tot) * 100; return `${COLORS[i % 7]} ${a.toFixed(2)}% ${acc.toFixed(2)}%`; });
    return `<div class="donutwrap"><div class="donut" role="img" aria-label="Spending by category this month" style="background:conic-gradient(${stops.join(',')})"><div class="hole"><small>THIS MONTH</small><b>₹${FF.aed(tot)}</b></div></div>
      <div class="legend">${top.map((r, i) => `<div class="lg"><i style="background:${COLORS[i % 7]}"></i><span>${esc(r[0])}</span><em>${Math.round((r[1] / tot) * 100)}%</em><b>${FF.aed(r[1])}</b></div>`).join('')}</div></div>`;
  }

  function table(b) {
    const w = Math.max(b.head.length, ...b.rows.map((r) => r.length));
    const pad = (r) => Array.from({ length: w }, (_, i) => r[i] || '');
    if (!b.rows.length) return `<div class="note">Nothing yet.</div>`;
    return `<div class="tbl"><table><thead><tr>${pad(b.head).map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) =>
      `<tr${/^total/i.test(r[0] || '') ? ' class="total"' : ''}>${pad(r).map((c) => `<td class="${isNum(c) ? 'n' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  function render() {
    const secs = D.sections.map((s, si) => `<section class="card" style="flex-basis:100%"><h2>${esc(s.title.replace(/^\d+\s*·\s*/, ''))}</h2>
      ${si === 0 && s.blocks[0] && s.blocks[0].head ? donut(s.blocks[0]) : ''}
      ${s.blocks.map((b) => (b.head ? table(b) : `<div class="${b.strong ? 'note' : 'small'}">${b.strong ? '<b>' + esc(b.note) + '</b>' : esc(b.note)}</div>`)).join('')}</section>`).join('');
    $app.innerHTML = `<div class="wrap"><header><div class="brand"><div class="logo" aria-hidden="true">IN</div><div><div class="title">India accounts</div><div class="sub">From the India Summary tab · amounts in ₹</div></div></div>
      <div class="tools"><a class="btn" href="/">← Dashboard</a><button class="btn primary" id="refresh"${loading ? ' disabled' : ''}>${loading ? 'Refreshing…' : 'Refresh'}</button><button class="btn" data-theme-btn id="theme"></button><div class="upd">Updated ${esc(FF.ago(D.updated))}</div></div></header>
      ${D._cached ? '<div class="banner info">Offline — showing the last data loaded.</div>' : ''}
      <div class="row">${secs || '<div class="note">The India Summary tab is empty.</div>'}</div><div class="foot">Visible only to you.</div></div>`;
    FF.applyTheme();
  }

  $app.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.id === 'refresh') load(true);
    if (b.id === 'theme') FF.toggleTheme();
  });
  start();
})();
