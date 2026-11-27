/**
 * Api.gs — read / write API for the Family Finance web app (PWA on Cloudflare Pages). 27 Nov 2026.
 * --------------------------------------------------------------------------------------------
 * A THIRD file in the same Apps Script project as Code.gs and Dashboard.gs (＋ → Script → "Api").
 *
 * Only the Cloudflare Pages proxy calls this. It sends {"api": "read" | "write", "key": <DASH_API_KEY>, …}.
 * Anything without an "api" field goes to the SMS forwarder's doPost_ exactly as before.
 *
 * One-time setup: run setupDashboardApi() from the editor (▶ Run) → copy the key it shows into the
 * Cloudflare secret APPS_SCRIPT_KEY. Running it again makes a NEW key (the old one stops at once).
 */

const API_MAX_BODY = 4000;
const API_PERIODS = 7;                 // current + 6 earlier cycles
const API_FAIL_MAX = 20, API_FAIL_LOCK_SEC = 900;

/** ▶ Run once from the editor. Shows the key once; paste it into Cloudflare (APPS_SCRIPT_KEY). */
function setupDashboardApi() {
  const key = makeSecret_();
  PropertiesService.getScriptProperties().setProperty('DASH_API_KEY', key);
  try {
    SpreadsheetApp.getUi().alert('Dashboard API key — shown only this once',
      'Paste this into Cloudflare → Pages → family-finance-dashboard → Settings → Variables and secrets → APPS_SCRIPT_KEY (type: Secret).\n\n' + key,
      SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (err) {
    Logger.log('Dashboard API key (copy it now, then clear this log): ' + key);
  }
}

/** Called first by doPost. Returns a reply for API requests, or null so doPost_ handles the SMS forwarder. */
function apiPost_(e) {
  const raw = e && e.postData && typeof e.postData.contents === 'string' ? e.postData.contents : '';
  if (!raw || raw.length > API_MAX_BODY || raw.indexOf('"api"') === -1) return null;
  let d;
  try { d = JSON.parse(raw); } catch (err) { return null; }
  if (!d || typeof d !== 'object' || Array.isArray(d) || typeof d.api !== 'string') return null;

  const cache = CacheService.getScriptCache();
  if (Number(cache.get('API_FAILS') || 0) >= API_FAIL_MAX) return reply_({ ok: false, error: 'locked' });
  const want = PropertiesService.getScriptProperties().getProperty('DASH_API_KEY');
  if (!want || typeof d.key !== 'string' || !sameText_(d.key, want)) {
    cache.put('API_FAILS', String(Number(cache.get('API_FAILS') || 0) + 1), API_FAIL_LOCK_SEC);
    return reply_({ ok: false, error: 'auth' });
  }
  try {
    if (d.api === 'read') return reply_(apiRead_());
    if (d.api === 'write') return reply_(apiWrite_(d));
    if (d.api === 'india') return reply_(apiIndia_());
    return reply_({ ok: false, error: 'invalid' });
  } catch (err) {
    return reply_({ ok: false, error: 'server' });
  }
}

// =====================================================================
//  read — everything the web app shows, from the same model as 📊 Summary
// =====================================================================
function apiRead_() {
  const M = financeModel_();
  const P = M.P, now = M.now;
  const keys = periodKeys_(M).slice(0, API_PERIODS);
  const keep = new Set(keys);
  const iso = d => (d ? new Date(d).toISOString() : '');
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const noteOf = k => (M.kept && M.kept[k] && M.kept[k].note) || '';
  const groupOf = e => {
    if (e.fixed || e.src === 'fixed') return 'fixed';
    const ci = M.cardInfo[e.card];
    if (ci && ci.tabby) return 'tabby';
    return e.group || 'other';
  };

  const tx = [];
  M.ledger.forEach(e => {
    if (e.time > now) return;
    const p = P.keyOf(e.time);
    if (!keep.has(p)) return;
    tx.push({ k: e.key, t: iso(e.time), a: r2(e.amount), m: String(e.show && e.show[2] || e.item || ''), c: e.cat, it: e.item,
      card: e.cardName || '', g: groupOf(e), kind: e.fixed ? 'fixed' : 'spend', p, n: noteOf(e.key),
      ed: e.src === 'sms' || e.src === 'refund' });
  });
  // Deposits: money in (salary, transfers in…). Transfers to self and refunds are not deposits.
  M.hidden.forEach(r => {
    const cat = String(r[7] || '').trim(), type = String(r[3] || '');
    if (cat === 'Transfer to self' || cat === 'Refund' || type === 'Refund') return;
    if (!(type === 'Credit' || cat === 'Salary' || cat === 'Credit')) return;
    const t = new Date(r[0]);
    if (t > now) return;
    const p = P.keyOf(t);
    if (!keep.has(p)) return;
    const key = String(r[11]), k = M.keyOfRow[key] || '', ci = M.cardInfo[k];
    tx.push({ k: key, t: iso(t), a: r2(Math.abs(Number(r[1]) || 0)), m: String(r[2] || '') || (cat === 'Salary' ? 'Salary' : 'Money in'),
      c: cat || 'Credit', it: cat, card: ci ? ci.name : String(r[4] || ''), g: 'deposit', kind: 'dep', p, n: noteOf(key), ed: true });
  });
  tx.sort((a, b) => (a.t < b.t ? 1 : -1));

  const cards = cardBalances_(M).map(b => ({ name: b.name, owed: b.owed, limit: b.limit, avail: b.avail,
    used: b.limit !== null && b.avail !== null ? Math.max(0, r2(b.limit - b.avail)) : null, due: iso(b.dueDate), minDue: b.minDue,
    tabby: !!(M.cardInfo[b.key] && M.cardInfo[b.key].tabby) }));
  const debit = debitBalances_(M).map(b => ({ name: b.name, bank: b.bank, balance: b.balance, time: iso(b.time) }));

  const open = M.plans.filter(p => p.type === 'Instalment' && p.left > 0);
  const in30 = new Date(now.getTime() + 30 * 86400000);
  const tabby = {
    open: open.length, left: r2(open.reduce((t, p) => t + p.left, 0)),
    next30: r2(open.reduce((t, p) => t + p.dues.filter((d, i) => i >= p.paid && dayAt_(d) <= in30).length * p.each, 0)),
    plans: open.map(p => ({ merchant: p.x.merchant, each: r2(p.each), paid: p.paid, n: p.n, left: p.left, next: iso(p.next) })),
  };

  let sug = { ready: false, tips: [] };
  try { const s = suggestions_(M); sug = { ready: s.ready, startsOn: iso(s.startsOn), tips: (s.tips || []).map(t => String(t[0])), principle: s.principle || null }; }
  catch (err) { /* section stays empty */ }

  return { ok: true, updated: iso(now), hasSalary: P.hasSalary,
    periods: keys.map(k => ({ key: k, label: P.labelOf(k) })),
    categories: categoryList_(), notSpending: NOT_SPENDING, fixedCats: FIXED_CATS,
    tx, cards, debit, tabby, suggestions: sug };
}

// =====================================================================
//  write — category + note of one row, by key. Same effect as editing the sheet by hand.
// =====================================================================
function apiWrite_(d) {
  const key = typeof d.k === 'string' ? d.k.trim() : '';
  const cat = typeof d.category === 'string' ? d.category.trim() : '';
  const note = typeof d.note === 'string' ? d.note.trim().slice(0, 200) : '';
  if (!key || key.length > 120 || /^(fixed|fee)#/.test(key)) return { ok: false, error: 'invalid' };
  if (!cat || cat.length > 40) return { ok: false, error: 'invalid' };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return { ok: false, error: 'busy' };
  let merchant = '', found = false;
  try {
    const ss = SpreadsheetApp.getActive();
    // 1) A visible row: 📋 All Transactions, Category = col H, Note = col K, Key = col L.
    const main = ss.getSheetByName(T_MAIN);
    if (main && main.getLastRow() > 1) {
      const keys = main.getRange(2, 12, main.getLastRow() - 1, 1).getValues();
      const i = keys.findIndex(r => String(r[0]) === key);
      if (i >= 0) {
        const row = i + 2;
        main.getRange(row, 8).setValue(safeCell_(cat));
        main.getRange(row, 11).setValue(safeCell_(note));
        merchant = main.getRange(row, 3).getDisplayValue();
        found = true;
      }
    }
    // 2) A hidden row (salary, transfers in…): 🙈 Hidden Category ✏️ = col G, Key = col H; note kept in _kept col C.
    if (!found) {
      const hid = ss.getSheetByName(T_HIDDEN);
      if (hid && hid.getLastRow() >= HIDDEN_FIRST_ROW) {
        const vals = hid.getRange(HIDDEN_FIRST_ROW, 1, hid.getLastRow() - HIDDEN_FIRST_ROW + 1, HIDDEN_HEADERS.length).getValues();
        const i = vals.findIndex(r => String(r[7]) === key);
        if (i >= 0) {
          hid.getRange(HIDDEN_FIRST_ROW + i, 7).setValue(safeCell_(cat));
          merchant = String(vals[i][3] || '');
          found = true;
        }
      }
      const kept = ss.getSheetByName(T_KEPT);
      if (found && kept && kept.getLastRow() > 1) {
        const ks = kept.getRange(2, 1, kept.getLastRow() - 1, 1).getValues();
        const j = ks.findIndex(r => String(r[0]) === key);
        if (j >= 0) kept.getRange(j + 2, 3).setValue(safeCell_(note));
      }
    }
    if (!found) return { ok: false, error: 'notfound' };
    // "Always use this category for <merchant>" — the same rule-learning as a manual edit in All Transactions.
    if (d.always === true && cat !== TABBY_INST_CAT && cat !== TABBY_CARDPAY_CAT) learnRule_(merchant, cat);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  rebuildMain();          // redraws every tab (and the ✨ Dashboard) with the new category
  return { ok: true };
}

// =====================================================================
//  india — the 'India Summary' tab (IndiaSummary.gs) as sections + tables. Admin-only in the web app.
//  Read generically from the tab's values + colours, so later changes to the summary show up by themselves.
// =====================================================================
function apiIndia_() {
  const sh = SpreadsheetApp.getActive().getSheetByName('India Summary');
  if (!sh) return { ok: false, error: 'noindia' };
  const last = Math.min(sh.getLastRow(), 600), W = 10;
  if (last < 1) return { ok: true, updated: new Date().toISOString(), sections: [] };
  const rg = sh.getRange(1, 1, last, W);
  const vals = rg.getDisplayValues(), bgs = rg.getBackgrounds(), fcs = rg.getFontColors();
  const trim = r => { let n = r.length; while (n > 0 && String(r[n - 1]).trim() === '') n--; return r.slice(0, n).map(v => String(v).trim()); };
  const sections = [];
  let sec = null, block = null;
  for (let i = 1; i < last; i++) {                       // row 1 = tab title
    const bg = String(bgs[i][0]).toLowerCase(), row = trim(vals[i]);
    if (bg === '#274e13') { sec = { title: row[0] || '', blocks: [] }; sections.push(sec); block = null; continue; }
    if (!sec || !row.length) continue;
    if (bg === '#d9ead3') { block = { head: row, rows: [] }; sec.blocks.push(block); continue; }
    if (row.length === 1 && String(fcs[i][0]).toLowerCase() === '#666666') { sec.blocks.push({ note: row[0] }); block = null; continue; }
    if (block) block.rows.push(row);
    else sec.blocks.push({ note: row.join(' · '), strong: true });
  }
  return { ok: true, updated: new Date().toISOString(), sections };
}
