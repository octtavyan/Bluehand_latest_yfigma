# Build plan: item B1 first (admin calls to `serverFetch`), then C1-C6 one at a time

## Context
`plans/background-am-un-floofy-magpie.md` fixes the order and `partitioned-hopcroft.md` the scope. No fix is in code yet. Once the hardened edge guard is deployed, every admin screen that still sends `publicAnonKey` gets 401/403, so B1 comes first. `CLAUDE.md` rules apply: prove current behavior, add the new code next to the old, prove it end to end, then retire the old. No deploy, no production DB change, no deletions without approval. The next item starts only after the previous one is proven.

## B1 - migrate admin calls (this is what gets built first)
`serverFetch(path, init)` in `src/app/lib/serverApi.ts` already adds the session JWT (falls back to the anon key) and a default `Content-Type`. Per call: replace `fetch(`${SERVER_URL}${p}`, {headers: {Authorization: Bearer publicAnonKey ...}})` with `serverFetch(p, {method, body})`, drop the `Authorization` header, and remove the `publicAnonKey` and `SERVER_URL` imports once they are unused. Display-only uses of `SERVER_URL` (`AdminSettingsPage:774`, `PipedreamConfigTab:23`) stay.

Call sites found by grep (the floofy-magpie list is incomplete, these are the real counts):
- `pages/admin/AdminSettingsPage.tsx`: 6 calls (`netopia/settings` GET and POST at 89/128, `payment-gateway/settings` at 157/182, `revolut/settings` at 210/241)
- `components/admin/EmailConfigTab.tsx` (37, 80, 121), `EmailDomainChecker.tsx` (26, 70), `FgoConfigTab.tsx` (51, 100, 138), `CloudinaryConfigTab.tsx` (34, 76), `PipedreamConfigTab.tsx` (44, `netopia/ipn-queue`)
- `pages/admin/AdminUsersPage.tsx:57`, `AdminOrdersPage.tsx` (152 `invoice/generate` and 182, the first was missing from the list), `AdminOrderDetailPage.tsx` (244, 303, 360, 452, four calls, not three), `context/admin/orderActions.ts:90`
- `CloudinaryConfigTab`: when saving, omit `apiKey` if it still equals the masked value from the GET, so the mask is never written back.

Work in batches: the 5 config tabs, then `AdminSettingsPage`, then the orders and users files. After each batch run `pnpm build`, the tsc check against `e2e/tsc-baseline.txt` (52 errors), and the e2e.

Not touched in B1, because they are public flows that must keep the anon key: `CheckoutPage`, `PaymentSuccessPage`, `CartContext`. Open question for the owner: `services/cloudinaryService.ts:51` (`cloudinary/settings`) and `services/imagePreloader.ts:114` (`unsplash/settings`) are called from public pages. If the guard locks those routes to admins, the public site breaks. I will check the server guard (`index.tsx`) and report before touching them.

Done when: `grep -rn publicAnonKey src/app/pages/admin src/app/components/admin src/app/context/admin` returns nothing, the build is green, tsc stays at 52, and the e2e shows no regression (the pre-guard server must still work, since `serverFetch` falls back to anon when no session exists).

## After B1 (each item gated on the previous one being proven)
- **C1-C3**: `finalize-order` (`index.tsx:2453`) requires a verified IPN/status record. IPN secret (`webhook.tsx:30`) fails closed when `IPN_SHARED_SECRET` is unset. Server-side price recompute is skipped unless the owner confirms the DB tables are the source of truth.
- **C4**: DOMPurify replaces the blocklist in `LegalContent.tsx:29-41`. Use it in `BlogPostPage.tsx:143` and the admin blog preview. This adds one dependency, so I will ask before installing it.
- **C5**: remove or gate `POST /debug/log-payment-return` (caller is `PaymentSuccessPage:36`, so remove the call too). Cart session ids use `crypto.randomUUID()` (`CartContext`), plus a rate limit and TTL on the server.
- **B5/C6**: `ProtectedRoute` also checks `supabase.auth.getSession()`. The legacy plaintext login fallback (`AdminContext.tsx:392-396`, `adminUsers.ts:29-76`) is retired last, only after the owner confirms every admin has logged in through `/auth/login`.
- **Rollout** (migration, `scripts/deploy-edge.sh --apply`, secrets): owner-run, not done by me. Only edit `src/app/supabase/functions/server/`, never the root `supabase/` stub.

## Verification
After every item: `pnpm build` green, tsc at 52, e2e without regression. Negative tests for the server items: anon call to an admin route returns 401/403, unpaid finalize is rejected, unsigned IPN is rejected, an XSS payload renders inert.
