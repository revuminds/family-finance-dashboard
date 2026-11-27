// Shared helpers for the Pages Functions: Access auth, KV users, Apps Script calls.
// Secrets/vars (Cloudflare Pages → Settings → Variables and secrets):
//   APPS_SCRIPT_URL, APPS_SCRIPT_KEY, ADMIN_EMAIL, ACCESS_TEAM_DOMAIN (e.g. raju.cloudflareaccess.com), ACCESS_AUD
// KV binding: FF_KV (wrangler.toml)

export const SECTIONS = ['tiles', 'categories', 'trend', 'cards', 'deposits', 'debit', 'fixed', 'tabby', 'recent', 'suggestions'];
export const THEMES = ['system', 'light', 'dark'];

export function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });
}

const lc = (s) => String(s || '').trim().toLowerCase();

// ---------- Cloudflare Access JWT (RS256) ----------
let certCache = { at: 0, keys: [] };
const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

async function accessKeys(team) {
  if (Date.now() - certCache.at < 3600e3 && certCache.keys.length) return certCache.keys;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  const j = await r.json();
  certCache = { at: Date.now(), keys: j.keys || [] };
  return certCache.keys;
}

async function verifyAccess(request, env) {
  const team = String(env.ACCESS_TEAM_DOMAIN || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const aud = env.ACCESS_AUD;
  if (!team || !aud) return { error: 'setup' };
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token) return { error: 'auth' };
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return { error: 'auth' };
  let header, payload;
  try { header = JSON.parse(new TextDecoder().decode(b64u(h))); payload = JSON.parse(new TextDecoder().decode(b64u(p))); } catch { return { error: 'auth' }; }
  const keys = await accessKeys(team);
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk || header.alg !== 'RS256') return { error: 'auth' };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(s), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) return { error: 'auth' };
  const now = Date.now() / 1000;
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!auds.includes(aud) || (payload.exp && payload.exp < now) || payload.iss !== `https://${team}`) return { error: 'auth' };
  if (!payload.email) return { error: 'auth' };
  return { email: lc(payload.email) };
}

// ---------- Users (KV) ----------
export function defaultViewer() {
  return { role: 'viewer', sections: SECTIONS.filter((s) => s !== 'suggestions'), canEdit: false, theme: 'system' };
}

export async function getUser(env, email) {
  const admin = lc(env.ADMIN_EMAIL);
  const raw = await env.FF_KV.get('user:' + email, 'json');
  if (email === admin) {
    return { email, role: 'admin', sections: SECTIONS.slice(), canEdit: true, theme: (raw && raw.theme) || 'system', fixedAdmin: true };
  }
  if (!raw) return null;
  return {
    email,
    role: raw.role === 'admin' ? 'admin' : 'viewer',
    sections: (raw.sections || []).filter((s) => SECTIONS.includes(s)),
    canEdit: !!raw.canEdit || raw.role === 'admin',
    theme: THEMES.includes(raw.theme) ? raw.theme : 'system',
  };
}

/** Auth gate for every /api route. Returns {user} or {response}. */
export async function requireUser(context) {
  const { request, env } = context;
  if (!env.FF_KV) return { response: json({ ok: false, error: 'setup', message: 'KV binding FF_KV missing' }, 500) };
  const a = await verifyAccess(request, env);
  if (a.error === 'setup') return { response: json({ ok: false, error: 'setup', message: 'ACCESS_TEAM_DOMAIN / ACCESS_AUD not set' }, 500) };
  if (a.error) return { response: json({ ok: false, error: 'auth' }, 401) };
  const user = await getUser(env, a.email);
  if (!user) return { response: json({ ok: false, error: 'noaccess', email: a.email }, 403) };
  if (request.method !== 'GET' && request.headers.get('x-ff') !== '1') return { response: json({ ok: false, error: 'csrf' }, 403) };
  return { user };
}

// ---------- Apps Script ----------
export async function callSheet(env, body) {
  if (!env.APPS_SCRIPT_URL || !env.APPS_SCRIPT_KEY) throw new Error('APPS_SCRIPT_URL / APPS_SCRIPT_KEY not set');
  const r = await fetch(env.APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...body, key: env.APPS_SCRIPT_KEY }),
    redirect: 'follow',
  });
  const text = await r.text();
  try { return JSON.parse(text); } catch { throw new Error('Sheet did not return JSON'); }
}

export async function readBody(request, max = 4000) {
  const t = await request.text();
  if (t.length > max) throw new Error('too big');
  return JSON.parse(t || '{}');
}
