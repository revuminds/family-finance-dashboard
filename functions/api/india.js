import { requireUser, json, callSheet } from '../../lib/ff.js';

// India Summary — only the fixed admin (ADMIN_EMAIL). Nobody else, even other admins.
export async function onRequestGet(context) {
  const { user, response } = await requireUser(context);
  if (response) return response;
  if (!user.fixedAdmin) return json({ ok: false, error: 'forbidden' }, 403);
  const env = context.env, fresh = new URL(context.request.url).searchParams.get('fresh') === '1';
  try {
    if (!fresh) {
      const c = await env.FF_KV.get('cache:india', 'json');
      if (c && Date.now() - c.at < 120000) return json(c.data);
    }
    const d = await callSheet(env, { api: 'india' });
    if (!d || !d.ok) return json({ ok: false, error: (d && d.error) || 'sheet' }, 502);
    await env.FF_KV.put('cache:india', JSON.stringify({ at: Date.now(), data: d }), { expirationTtl: 3600 });
    return json(d);
  } catch (e) {
    return json({ ok: false, error: 'sheet' }, 502);
  }
}
