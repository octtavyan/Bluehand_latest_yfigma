# Unsplash random words: admin to frontend

## Context
The words saved in admin (`curatedQueries`) mostly don't reach the frontend. There are two stores with the same name:
- Admin (`AdminUnsplashPage.tsx`, via `src/app/lib/data/unsplash.ts`) writes the SQL table `unsplash_settings`.
- The server (`index.tsx:2708/2722`) and the preloader (`imagePreloader.ts:112`) use the KV key `unsplash_settings`. Nothing in the frontend ever writes it.
- `HomePage.tsx:37` reads the SQL table with the anon key. The migration `20261018_security_hardening.sql:119-124` revokes anon access, so it most likely falls back to defaults silently (inferred, not tested).
- `TablouriCanvasPage.tsx:124,400` use a hardcoded word list. The preloader caches for 30 min in sessionStorage and ignores `randomImageCount`.

## Approach
Make the server KV the single source of truth. It is already public-masked for GET and full-admin for POST in `route-policy.tsx:66-67`. Follow the "add next to old code, prove, then retire" rule.

1. Prove current behavior: `curl` GET `/unsplash/settings` with the anon key and compare it with the admin-saved words.
2. Admin: in `AdminUnsplashPage.tsx`, load and save through `serverFetch('/unsplash/settings')` (GET, then POST `{curatedQueries, randomImageCount}`). Add a `randomImageCount` input. Leave `unsplashSettingsService` in place for now.
3. Frontend readers: switch `HomePage.tsx:37` to the same endpoint, preferably via a small shared helper (reuse the preloader's fetch) so there is one read path.
4. `TablouriCanvasPage.tsx`: replace the hardcoded lists (lines 124 and 400) with the shared settings. Keep the hardcoded list only as a fallback.
5. Preloader: shorten or version the sessionStorage cache so admin changes show up quickly (for example, invalidate when the settings hash changes).
6. Retire the old path only after it has zero references (grep), `pnpm build` is green, tsc has no new errors vs `e2e/tsc-baseline.txt`, and e2e is green. Then remove `unsplashSettingsService` and `HomePage.backup.tsx`. The SQL table stays untouched (no production DB changes without approval).

## Verification
- `pnpm build`.
- `pnpm exec tsc -p tsconfig.check.json | grep "error TS"` compared against the baseline (52 errors).
- Add an e2e test: save words through the admin, then check that the home and `/tablouri-canvas` requests use them.
- Live check with the anon key: GET `/unsplash/settings` returns 200 and POST without an admin JWT returns 401/403.
- No deploy is needed for the frontend. The server routes already exist in the live version, which I haven't confirmed.
