import { requireUser, json, callSheet } from '../../lib/ff.js';

const CACHE_KEY = 'cache:sheet';
const CACHE_SEC = 120;

async function sheetData(env, fresh) {
  if (!fresh) {
    const c = await env.FF_KV.get(CACHE_KEY, 'json');
    if (c && Date.now() - c.at < CACHE_SEC * 1000) return c.data;
  }
  const d = await callSheet(env, { api: 'read' });
  if (!d || !d.ok) throw new Error('sheet:' + ((d && d.error) || 'error'));
  await env.FF_KV.put(CACHE_KEY, JSON.stringify({ at: Date.now(), data: d }), { expirationTtl: 3600 });
  return d;
}

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Totals per period — always computed here, so a user without "recent" still gets tiles and charts. */
function aggregate(d) {
  const out = {};
  d.periods.forEach((p) => {
    out[p.key] = { spent: 0, fixed: 0, dep: 0, byCat: {}, byGroup: { credit: 0, debit: 0, tabby: 0, cash: 0, other: 0 }, fixedItems: {}, depItems: {}, unc: 0 };
  });
  d.tx.forEach((t) => {
    const a = out[t.p];
    if (!a) return;
    if (t.kind === 'spend') {
      a.spent += t.a;
      a.byCat[t.c] = (a.byCat[t.c] || 0) + t.a;
      a.byGroup[t.g in a.byGroup ? t.g : 'other'] += t.a;
      if (t.c === 'Uncategorized') a.unc++;
    } else if (t.kind === 'fixed') {
      a.fixed += t.a;
      const n = t.it || t.c;
      a.fixedItems[n] = (a.fixedItems[n] || 0) + t.a;
    } else if (t.kind === 'dep') {
      a.dep += t.a;
      const n = t.c === 'Salary' ? 'Salary' : 'Transfers in';
      const x = a.depItems[n] || (a.depItems[n] = { amt: 0, n: 0, last: '' });
      x.amt += t.a; x.n++; if (!x.last || t.t > x.last) x.last = t.t;
    }
  });
  Object.values(out).forEach((a) => {
    a.spent = r2(a.spent); a.fixed = r2(a.fixed); a.dep = r2(a.dep); a.grand = r2(a.spent + a.fixed);
    Object.keys(a.byCat).forEach((k) => (a.byCat[k] = r2(a.byCat[k])));
    Object.keys(a.byGroup).forEach((k) => (a.byGroup[k] = r2(a.byGroup[k])));
    Object.keys(a.fixedItems).forEach((k) => (a.fixedItems[k] = r2(a.fixedItems[k])));
  });
  return out;
}

/** Only what this user may see (filtering happens here, never in the browser). */
function viewFor(user, d) {
  const S = new Set(user.sections);
  const agg = aggregate(d);
  const per = {};
  Object.keys(agg).forEach((k) => {
    const a = agg[k], o = {};
    if (S.has('tiles')) Object.assign(o, { spent: a.spent, fixed: a.fixed, grand: a.grand, dep: a.dep });
    if (S.has('categories')) o.byCat = a.byCat;
    if (S.has('trend')) { o.grand = a.grand; o.byGroup = a.byGroup; }
    if (S.has('fixed')) { o.fixedItems = a.fixedItems; o.fixed = a.fixed; }
    if (S.has('deposits')) o.depItems = a.depItems;
    if (S.has('recent')) o.unc = a.unc;
    per[k] = o;
  });
  const v = { ok: true, updated: d.updated, hasSalary: d.hasSalary, periods: d.periods, per, sections: user.sections, canEdit: user.canEdit };
  if (S.has('cards')) v.cards = d.cards.filter((c) => S.has('tabby') || !c.tabby);
  if (S.has('debit')) v.debit = d.debit;
  if (S.has('tabby')) v.tabby = d.tabby;
  if (S.has('suggestions')) v.suggestions = d.suggestions;
  if (S.has('recent')) {
    v.tx = d.tx
      .filter((t) => t.kind === 'spend' || (t.kind === 'fixed' && S.has('fixed')) || (t.kind === 'dep' && S.has('deposits')))
      .map((t) => ({ ...t, ed: user.canEdit && t.ed }));
    if (user.canEdit) { v.categories = d.categories; v.notSpending = d.notSpending; }
  }
  return v;
}

export async function onRequestGet(context) {
  const { user, response } = await requireUser(context);
  if (response) return response;
  const fresh = new URL(context.request.url).searchParams.get('fresh') === '1';
  try {
    const d = await sheetData(context.env, fresh);
    return json(viewFor(user, d));
  } catch (e) {
    return json({ ok: false, error: 'sheet', message: String(e.message || e).slice(0, 120) }, 502);
  }
}
