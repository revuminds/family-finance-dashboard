import { requireUser, json, readBody, THEMES } from '../../lib/ff.js';

export async function onRequestPost(context) {
  const { user, response } = await requireUser(context);
  if (response) return response;
  let b;
  try { b = await readBody(context.request, 200); } catch { return json({ ok: false, error: 'invalid' }, 400); }
  if (!THEMES.includes(b.theme)) return json({ ok: false, error: 'invalid' }, 400);
  const k = 'user:' + user.email;
  const raw = (await context.env.FF_KV.get(k, 'json')) || {};
  raw.theme = b.theme;
  await context.env.FF_KV.put(k, JSON.stringify(raw));
  return json({ ok: true });
}
