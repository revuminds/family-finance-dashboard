# Family Finance PWA

Static front end (`public/`) + Cloudflare Pages Functions (`functions/api/`) proxying the "Family Finance" Google Sheet (Apps Script).
Auth: Cloudflare Access (email one-time code). Real gate: KV allowlist `user:<email>` → `{role, sections, canEdit, theme}`. `ADMIN_EMAIL` is always admin.

## Cloudflare Pages settings
- Build command: none · Build output: `public` (from `wrangler.toml`) · KV binding `FF_KV` (from `wrangler.toml`)
- Secrets: `APPS_SCRIPT_URL`, `APPS_SCRIPT_KEY`, `ADMIN_EMAIL`, `ACCESS_TEAM_DOMAIN` (e.g. `name.cloudflareaccess.com`), `ACCESS_AUD`

## Apps Script
`apps-script/Api.gs` = new file in the sheet's script project; `doPost` in Code.gs calls `apiPost_` first. Run `setupDashboardApi()` once for the key. Redeploy as a New version.

## API
- `GET /api/me` · `GET /api/data[?fresh=1]` (sheet cached 2 min in KV) · `POST /api/tx` `{k, category, note, always}` · `POST /api/theme`
- Admin: `GET/POST/DELETE /api/admin/users`
- Non-GET calls need header `x-ff: 1`.
