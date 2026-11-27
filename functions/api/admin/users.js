import { requireUser, json, readBody, SECTIONS } from '../../../lib/ff.js';

const EMAIL_RE = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[a-z]{2,}$/i;

async function gate(context) {
  const r = await requireUser(context);
  if (r.response) return r;
  if (r.user.role !== 'admin') return { response: json({ ok: false, error: 'forbidden' }, 403) };
  return r;
}

export async function onRequestGet(context) {
  const { response } = await gate(context);
  if (response) return response;
  const env = context.env, admin = String(env.ADMIN_EMAIL || '').trim().toLowerCase();
  const users = [];
  let cursor;
  do {
    const page = await env.FF_KV.list({ prefix: 'user:', cursor });
    for (const k of page.keys) {
      const email = k.name.slice(5);
      if (email === admin) continue;
      const v = (await env.FF_KV.get(k.name, 'json')) || {};
      users.push({ email, role: v.role === 'admin' ? 'admin' : 'viewer', sections: (v.sections || []).filter((s) => SECTIONS.includes(s)), canEdit: !!v.canEdit });
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  users.sort((a, b) => a.email.localeCompare(b.email));
  return json({ ok: true, admin, sections: SECTIONS, users });
}

export async function onRequestPost(context) {
  const { response } = await gate(context);
  if (response) return response;
  let b;
  try { b = await readBody(context.request, 2000); } catch { return json({ ok: false, error: 'invalid' }, 400); }
  const email = String(b.email || '').trim().toLowerCase();
  const admin = String(context.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return json({ ok: false, error: 'email' }, 400);
  if (email === admin) return json({ ok: false, error: 'fixedadmin' }, 400);
  const key = 'user:' + email;
  const old = (await context.env.FF_KV.get(key, 'json')) || {};
  const rec = {
    role: b.role === 'admin' ? 'admin' : 'viewer',
    sections: Array.isArray(b.sections) ? b.sections.filter((s) => SECTIONS.includes(s)) : SECTIONS.filter((s) => s !== 'suggestions'),
    canEdit: b.role === 'admin' ? true : !!b.canEdit,
    theme: old.theme || 'system',
  };
  if (rec.role === 'admin') rec.sections = SECTIONS.slice();
  await context.env.FF_KV.put(key, JSON.stringify(rec));
  return json({ ok: true });
}

export async function onRequestDelete(context) {
  const { response } = await gate(context);
  if (response) return response;
  const email = String(new URL(context.request.url).searchParams.get('email') || '').trim().toLowerCase();
  const admin = String(context.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (!email || email === admin) return json({ ok: false, error: 'invalid' }, 400);
  await context.env.FF_KV.delete('user:' + email);
  return json({ ok: true });
}
