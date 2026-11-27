// Family Finance — admin: who can see what.
(function () {
  const { esc, api } = FF;
  const $app = document.getElementById('app');
  const NAMES = { tiles: 'Summary tiles', categories: 'Spending by category', trend: 'Monthly trend', cards: 'Credit cards', deposits: 'Deposits',
    debit: 'Debit balances', fixed: 'Fixed costs', tabby: 'Tabby', recent: 'Recent transactions', suggestions: 'Suggestions' };
  let D = null, me = null, busy = false;

  async function start() {
    try {
      me = await api('/api/me');
      if (me.theme && me.theme !== FF.theme) FF.setTheme(me.theme, false);
      if (me.role !== 'admin') return FF.screen($app, 'Admins only', 'This page is for the family admin.', '<a class="btn primary" href="/">Back to dashboard</a>');
      await load();
    } catch (e) {
      if (e.code === 'noaccess') return FF.screen($app, 'No access', 'This email is not on the family list.');
      if (e.code === 'signin') return FF.screen($app, 'Please sign in again', 'Your session has ended.', '<button class="btn primary" onclick="location.reload()">Sign in</button>');
      FF.screen($app, 'Something went wrong', esc(e.message), '<button class="btn primary" onclick="location.reload()">Try again</button>');
    }
  }
  async function load() { D = await api('/api/admin/users'); render(); }

  function userCard(u) {
    return `<div class="user" data-email="${esc(u.email)}">
      <div class="uh"><b>${esc(u.email)}</b>
        <select class="btn" data-role aria-label="Role for ${esc(u.email)}"><option value="viewer"${u.role === 'viewer' ? ' selected' : ''}>Viewer</option><option value="admin"${u.role === 'admin' ? ' selected' : ''}>Admin</option></select></div>
      <div class="lab">SECTIONS</div>
      <div class="chips">${D.sections.map((s) => `<button class="chip" data-sec="${s}" aria-pressed="${u.role === 'admin' || u.sections.indexOf(s) !== -1}"${u.role === 'admin' ? ' disabled' : ''}>${esc(NAMES[s] || s)}</button>`).join('')}</div>
      <label class="sw"><input type="checkbox" data-edit${u.canEdit || u.role === 'admin' ? ' checked' : ''}${u.role === 'admin' ? ' disabled' : ''}> Can edit categories &amp; notes</label>
      <div class="acts"><button class="btn ghost" data-remove>Remove</button><button class="btn primary" data-save>Save</button></div>
    </div>`;
  }

  function render() {
    $app.innerHTML = `<div class="wrap" style="max-width:820px">
      <header><div class="brand"><div class="logo" aria-hidden="true">FF</div><div><div class="title">People &amp; access</div><div class="sub">Who can open Family Finance, and what they see</div></div></div>
        <div class="tools"><a class="btn" href="/">← Dashboard</a><button class="btn" data-theme-btn id="theme"></button></div></header>
      <div class="user"><div class="uh"><b>${esc(D.admin)}</b><span class="small">Admin (fixed) · sees everything</span></div></div>
      ${D.users.map(userCard).join('') || '<div class="note">No one else yet.</div>'}
      <form class="user" id="add"><label class="lab" for="newEmail">ADD SOMEONE</label>
        <div class="addf"><input id="newEmail" class="inp" type="email" required placeholder="name@example.com" autocomplete="off"><button class="btn primary" type="submit">Add</button></div>
        <div class="small">They sign in with a one-time code sent to this email. New people start as viewers without editing; adjust below after adding.</div></form>
      <div class="foot">Changes apply on their next refresh.</div></div>`;
    FF.applyTheme();
  }

  function collect(card) {
    const role = card.querySelector('[data-role]').value;
    return { email: card.dataset.email, role,
      sections: [...card.querySelectorAll('[data-sec]')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.sec),
      canEdit: card.querySelector('[data-edit]').checked };
  }

  async function act(fn, ok) {
    if (busy) return; busy = true;
    try { await fn(); FF.toast(ok); await load(); } catch (e) { FF.toast(e.code === 'email' ? 'That email does not look right' : 'Could not save — try again'); }
    busy = false;
  }

  $app.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.id === 'theme') return FF.toggleTheme();
    const card = b.closest('[data-email]');
    if (b.dataset.sec) { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); return; }
    if (b.hasAttribute('data-save') && card) return act(() => api('/api/admin/users', { body: collect(card) }), 'Saved');
    if (b.hasAttribute('data-remove') && card) {
      if (!confirm('Remove ' + card.dataset.email + '? They will lose access.')) return;
      return act(() => api('/api/admin/users?email=' + encodeURIComponent(card.dataset.email), { method: 'DELETE' }), 'Removed');
    }
  });
  $app.addEventListener('change', (ev) => {
    if (ev.target.matches('[data-role]')) {
      const card = ev.target.closest('[data-email]'), adm = ev.target.value === 'admin';
      card.querySelectorAll('[data-sec]').forEach((c) => { c.disabled = adm; if (adm) c.setAttribute('aria-pressed', 'true'); });
      const e = card.querySelector('[data-edit]'); e.disabled = adm; if (adm) e.checked = true;
    }
  });
  $app.addEventListener('submit', (ev) => {
    if (ev.target.id !== 'add') return;
    ev.preventDefault();
    const email = document.getElementById('newEmail').value.trim();
    act(() => api('/api/admin/users', { body: { email, role: 'viewer' } }), 'Added ' + email);
  });

  start();
})();
