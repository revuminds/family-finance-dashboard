import { requireUser, json, readBody, callSheet } from '../../lib/ff.js';

// POST {k, category, note, always} → saves to the sheet (category + note only; amount/date/merchant are read-only).
export async function onRequestPost(context) {
  const { user, response } = await requireUser(context);
  if (response) return response;
  if (!user.canEdit || !user.sections.includes('recent')) return json({ ok: false, error: 'forbidden' }, 403);
  let b;
  try { b = await readBody(context.request, 1000); } catch { return json({ ok: false, error: 'invalid' }, 400); }
  const k = typeof b.k === 'string' ? b.k : '';
  const category = typeof b.category === 'string' ? b.category.trim() : '';
  const note = typeof b.note === 'string' ? b.note.slice(0, 200) : '';
  if (!k || k.length > 120 || !category || category.length > 40) return json({ ok: false, error: 'invalid' }, 400);
  try {
    const r = await callSheet(context.env, { api: 'write', k, category, note, always: b.always === true });
    if (!r || !r.ok) return json({ ok: false, error: (r && r.error) || 'sheet' }, 502);
    await context.env.FF_KV.delete('cache:sheet');
    return json({ ok: true });
  } catch (e) {
    return json({ ok: false, error: 'sheet' }, 502);
  }
}
