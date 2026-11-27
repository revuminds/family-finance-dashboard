// Shared by index.html and admin.html: theme, API calls, small helpers.
(function () {
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  let pref = 'system';
  try { pref = localStorage.getItem('ff-theme') || 'system'; } catch (e) { /* private mode */ }

  function apply() {
    const mode = pref === 'system' ? (media.matches ? 'dark' : 'light') : pref;
    root.dataset.theme = mode;
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = mode === 'dark' ? '#0B1020' : '#F5F7FB';
    document.querySelectorAll('[data-theme-btn]').forEach((b) => {
      b.textContent = mode === 'dark' ? '☀ Light' : '☾ Dark';
      b.setAttribute('aria-label', mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    });
  }
  apply();
  media.addEventListener && media.addEventListener('change', apply);

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function api(path, opts = {}) {
    const init = { credentials: 'same-origin', redirect: 'manual', headers: {} };
    if (opts.body !== undefined) {
      init.method = opts.method || 'POST';
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    } else if (opts.method) init.method = opts.method;
    if (init.method && init.method !== 'GET') init.headers['x-ff'] = '1';
    let r;
    try { r = await fetch(path, init); } catch (e) { const err = new Error('offline'); err.code = 'offline'; throw err; }
    if (r.type === 'opaqueredirect' || r.status === 401) { const err = new Error('signin'); err.code = 'signin'; throw err; }
    let j = null;
    try { j = await r.json(); } catch (e) { const err = new Error('signin'); err.code = 'signin'; throw err; }
    if (!r.ok || !j.ok) { const err = new Error((j && (j.message || j.error)) || 'error'); err.code = (j && j.error) || 'error'; err.data = j; throw err; }
    j._cached = r.headers.get('x-ff-cache') === '1';
    return j;
  }

  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  window.FF = {
    esc, api, toast,
    get theme() { return pref; },
    setTheme(p, save) {
      pref = p;
      try { localStorage.setItem('ff-theme', p); } catch (e) { /* ignore */ }
      apply();
      if (save) api('/api/theme', { body: { theme: p } }).catch(() => {});
    },
    toggleTheme() { FF.setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark', true); },
    applyTheme: apply,
    aed(n, dp) { return (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: dp || 0, maximumFractionDigits: dp || 0 }); },
    ago(iso) {
      if (!iso) return '';
      const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
      if (s < 60) return 'just now';
      if (s < 3600) return Math.round(s / 60) + ' min ago';
      if (s < 86400) return Math.round(s / 3600) + ' h ago';
      return Math.round(s / 86400) + ' d ago';
    },
    day(iso, withYear) {
      if (!iso) return '';
      return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: withYear ? 'numeric' : undefined, timeZone: 'Asia/Dubai' });
    },
    screen(el, title, text, btn) {
      el.innerHTML = `<div class="center"><div class="logo">FF</div><div class="title">${esc(title)}</div><div class="sub" style="max-width:420px">${text}</div>${btn || ''}</div>`;
    },
  };

  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
})();
