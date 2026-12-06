# Unsplash random words: admin -> frontend (single source of truth)

## Context
Words saved in admin (`curatedQueries`) don't reach the frontend. Two unrelated stores share the name `unsplash_settings`:
- SQL table: written by `AdminUnsplashPage.tsx` via `unsplashSettingsService` (`src/app/lib/data/unsplash.ts`); read by `HomePage.tsx:37` with the anon key. The 20261018 security migration likely blocks anon reads, so Home silently falls back to defaults (inferred, to be proven in step 1).
- KV key: read/written by server `index.tsx` GET/POST `/unsplash/settings` (public GET is masked, POST is full-admin per `route-policy.tsx:66-67`); read by `imagePreloader.ts:112` through `serverFetch`. Nothing in the frontend writes it.
- `TablouriCanvasPage.tsx:124` and `:400` use hardcoded lists; the preloader caches for 30 min in sessionStorage.

Decision: the server KV (`/unsplash/settings`) becomes the only source. No server change, no deploy, no DB change.

## Steps (per project rule: add next to old code, prove, then retire; one item at a time)
1. **Prove current behavior.** `curl` GET `/functions/v1/make-server-bbc0c500/unsplash/settings` with the anon key and record the response (read-only).
2. **Shared reader.** Add `getUnsplashSettings()` to `src/app/services/imagePreloader.ts` (or a tiny sibling file) built on `serverFetch('/unsplash/settings')`. Returns `{ curatedQueries, randomImageCount }` with the existing defaults on failure. Make `loadImagesInBackground` use it (removes its inline fetch).
3. **Admin.** In `AdminUnsplashPage.tsx`, `loadSettings`/`saveSettings` use `serverFetch` (GET, then POST `{ curatedQueries, randomImageCount }`; the server keeps the stored `accessKey` when none is sent). Add a `randomImageCount` number input. After a successful save call `imagePreloader.clearCache()`. Leave `unsplashSettingsService` untouched for now.
4. **HomePage.tsx:37.** Replace the dynamic import of `unsplashSettingsService` with `getUnsplashSettings()`.
5. **TablouriCanvasPage.tsx.** Replace the hardcoded `curatedQueries`/`imageCount` at lines ~124 and ~400 with `getUnsplashSettings()`; the hardcoded list stays only as the fallback inside the helper.
6. **Cache freshness.** Cut `CACHE_DURATION` to a few minutes and store a settings signature (queries + count) with the cache; discard the cache if the signature differs from the freshly fetched settings.
7. **Retire old path** only after: grep shows zero references to `unsplashSettingsService`, `pnpm build` green, tsc matches `e2e/tsc-baseline.txt` (52 errors, ignoring line numbers), e2e green. Then remove `unsplashSettingsService` and `HomePage.backup.tsx` (check it is unreferenced first). The SQL table and `DatabaseManagementTab` entries stay (no production DB changes without approval).

## Critical files
- `src/app/pages/admin/AdminUnsplashPage.tsx`
- `src/app/services/imagePreloader.ts`
- `src/app/pages/HomePage.tsx`, `src/app/pages/TablouriCanvasPage.tsx`
- `src/app/lib/data/unsplash.ts` (retire last)
- Reuse: `serverFetch` in `src/app/lib/serverApi.ts`; server routes already exist.

## Verification
- `pnpm build`.
- `pnpm exec tsc -p tsconfig.check.json | grep "error TS"` vs `e2e/tsc-baseline.txt`.
- Add an e2e test under `e2e/`: save words in admin, then assert Home and `/tablouri-canvas` Unsplash requests use those queries.
- Live check with the anon key: GET `/unsplash/settings` returns 200 with no `accessKey`; POST without an admin JWT returns 401/403. If the live server predates `accessGuard`, report that (it is the separate unresolved security issue, and the leaked token still needs revoking and provider keys rotating).
- No deploy needed for this change.
