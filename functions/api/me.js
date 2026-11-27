import { requireUser, json } from '../../lib/ff.js';

export async function onRequestGet(context) {
  const { user, response } = await requireUser(context);
  if (response) return response;
  return json({ ok: true, email: user.email, role: user.role, sections: user.sections, canEdit: user.canEdit, theme: user.theme, india: !!user.fixedAdmin });
}
