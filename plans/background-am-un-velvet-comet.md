# Plan: end-to-end backend/frontend audit and safe optimisation

## Context
The site was built over a year with a lot of trial and error. It works, but nobody has verified that frontend and backend agree end to end. The redesign is done, but the backend (one Supabase Edge Function, `make-server-bbc0c500`, Hono, about 2800 lines in `index.tsx`) was never deployed with the new routes. The owner's rules going forward:
- Never delete anything until we know, end to end, that it is unused or replaced.
- Only replace code with something shorter, lighter and more secure.
- Change nothing until the next fix is proven to work.
- Write these rules into the project config file.

Nothing is deleted or deployed by this plan until each step's verification passes.

## Audit findings (read-only exploration)

### A. Structural
1. The deployable folder is a stub. `supabase/functions/server/index.tsx` (26 lines, only `/make-server-55d7bb43/health`, table `kv_store_55d7bb43`) is what the CLI would deploy.
2. The real server is in `src/app/supabase/functions/server/` (`index.tsx` 2777 lines, `auth.tsx`, `guard.tsx`, `route-policy.tsx`, `password-reset.tsx`, `security.tsx`, `rate-limit.tsx`, `kv_store.tsx`, `invoice.tsx`, `fgo.tsx`, `webhook.tsx`, ...). The frontend calls this one via `src/app/lib/serverApi.ts:4`.
3. `config.toml` (`verify_jwt=false`) and the migration `20261018_security_hardening.sql` sit under `src/app/supabase/`, not deployed.
4. No supabase CLI installed, no `.figma/make/deploy`, no CI, no host config. The only script is `vite build`.
5. No CLAUDE.md or rules file exists. `guidelines/Guidelines.md` is the untouched template.

### B. Contract bugs (frontend vs backend)
1. **Admin screens send the anon key to admin-only routes**, so they return 401/403 once the new guard is deployed. Affected files use raw `fetch` with `publicAnonKey`: `AdminSettingsPage.tsx`, `EmailConfigTab.tsx`, `EmailDomainChecker.tsx`, `FgoConfigTab.tsx`, `CloudinaryConfigTab.tsx`, `PipedreamConfigTab.tsx`, `AdminUsersPage.tsx:57`, `AdminOrdersPage.tsx:182`, `orderActions.ts:89`, `AdminOrderDetailPage.tsx` (243, 359, 451). The fix is `serverFetch` (`src/app/lib/serverApi.ts:13-24`), which sends the admin JWT.
2. Invoice: the frontend reads `cloudinaryUrl` (always `null` since `invoice.tsx:226`) and ignores `accessToken`, so `invoiceUrl` is always empty in the shipped email and in the admin screen.
3. `ordersService.getAll()` has a stale fallback column map (`client_*` vs `customer_*`).
4. Checkout never sends a postal code to `/invoice/generate`.
5. Legacy plaintext admin login fallback in `AdminContext.tsx:392-396` and `adminUsers.ts:29-76`. It reads `admin_users` including the `password` column through the anon client.

### C. Security (ordered by risk)
1. `POST /netopia/finalize-order` (`index.tsx:2453`) is public and sets `payment_status:'paid'` without verifying payment.
2. Netopia IPN endpoints are unsigned unless `IPN_SHARED_SECRET` is set (`webhook.tsx:30`).
3. The payment amount and price come from the browser (`CheckoutPage.tsx:239`). There is no server-side recalculation.
4. `LegalContent.tsx:29-41` HTML sanitizer is a blocklist and is bypassable (for example `java&#10;script:`). `BlogPostPage.tsx:143` and the admin blog preview have no sanitizing. DOMPurify or an allowlist is needed.
5. Public `POST /debug/log-payment-return` writes unbounded KV keys. Public cart routes have no rate limit or expiry and use guessable session ids (`Date.now()` + `Math.random`).
6. `ProtectedRoute` trusts the localStorage `admin_current_user` without checking the Supabase session.
7. CORS is `*` everywhere. The in-memory rate limiter is per isolate.
8. Roughly 130 `console.log` calls on the server, some with payloads and PII.

### D. Dead and duplicate (candidates only, not to be deleted yet)
- `PersonalizedCanvasPage.backup.tsx`, `HomePage.backup.tsx`
- duplicate `utils/supabase/info.tsx` (root and `src/app/utils`)
- `lib/data/legalPages.ts`, unused `getByPrefix`/`mget` in `kv_store.tsx`
- `.htaccess`/PHP leftovers in `php-files/`, `server-deploy/`
- stale `.env.example` (`VITE_*` never read) and `fanCourierService.ts` stub
- `POST /netopia/ipn` (no caller; duplicates `process-queue`)
- the redundant `/kv/legal_pages_*` routes
- PDF generator (still imported by `invoice.tsx:8`)
- `ProductsPage.tsx:39` / `SitemapPage.tsx:24` read `localStorage 'paintings'`, which nothing writes
- `pendingOrderData` in `CheckoutPage.tsx:345` is never read
- two `supabase-js` versions with a client built per request

## Approach: "prove, then improve, then retire"
Every item goes through the same loop. No step is skipped.
1. **Prove current behaviour.** Add or run a test or manual check showing how it works today (e2e, `tsc`, or a `curl` against the function).
2. **Improve additively.** Write the shorter and safer replacement next to the old code. Keep the old path behind it.
3. **Prove the replacement end to end.** The same check must pass, plus the new security case.
4. **Retire the old code only after step 3 passes**, and only if a grep shows zero references. Retire one item at a time.

## Steps

### Step 1: write the rules file
Create `/workspaces/default/code/CLAUDE.md` with the rules above, plus the project facts the next session needs:
- the live server path (`src/app/supabase/functions/server/`) and slug `make-server-bbc0c500`, project ref `uarntnjpoikeoigyatao`
- the warning that root `supabase/functions/server/` is a stale stub and must not be deployed
- the `serverFetch` rule: admin calls always use it, never the anon key
- the env var names, and that real secrets are never committed
- the prove -> improve -> prove -> retire loop

### Step 2: make deployment layout safe (no deploy yet)
- Add a small deploy script (`scripts/deploy-edge.sh`) that copies `src/app/supabase/functions/server/` to a temp `supabase/functions/make-server-bbc0c500/`, along with `config.toml`, and runs the CLI. It is dry-run by default.
- Leave the stale root stub in place until Step 7 confirms the real function is live, then rename it rather than delete it.

### Step 3: rebuild tooling and the baseline
Rebuild the tsc project and the Playwright e2e suite under `/workspaces/default/code/e2e/` (outside `src`). The previous `_tools/` was wiped. Record a baseline: `pnpm build`, `tsc`, e2e results. This is the "works today" reference for every later change.

### Step 4: fix the contract bugs (frontend, low risk, behaviour-preserving)
- Switch all the admin raw `fetch` calls in B1 to `serverFetch`. One file at a time, with a test or manual check after each.
- Make `CloudinaryConfigTab` robust: the GET is masked for non-full-admins, so saving must not wipe `apiKey`.
- Use the invoice `accessToken` to build the `/invoice/view/:n?token=` link, instead of the dead `cloudinaryUrl`.
- Fix the stale column map in `ordersService`.

### Step 5: security hardening (server first, additive)
In this order, each with a negative test:
1. `finalize-order`: require a verified paid status from the IPN or `netopia/status` record before creating the order.
2. Recompute prices and totals on the server from the DB size/product tables, and compare with the client total.
3. Require `IPN_SHARED_SECRET` (fail closed when unset).
4. Replace the legal/blog sanitizer with DOMPurify (or a strict allowlist) in `LegalContent.tsx` and the blog pages.
5. Debug route and carts: remove or gate the debug route, and add rate limits, TTL and unguessable ids (crypto random) to the cart routes.
6. Tie `ProtectedRoute` to `supabase.auth.getSession()`.
7. Narrow CORS to `SITE_URL` for admin routes.
8. Strip PII and payload logs.

### Step 6: shrink and unify the server (only after Steps 4 and 5 pass)
- Use a single shared `createServiceClient` (`auth-supabase.tsx`) and one `supabase-js` version.
- Deduplicate the order-creation logic that is copied across `finalize-order`, `process-queue` and `/netopia/ipn`.
- Split `index.tsx` into route modules so each file stays small.
- Each extraction is behaviour-preserving, with the e2e suite and the `curl` route checks run after each.

### Step 7: deploy (needs the owner)
Run only after Steps 3-5 are green locally:
1. Apply the `20261018_security_hardening.sql` migration to the live project (take a backup first).
2. Deploy the edge function with the script from Step 2.
3. Set secrets: `SITE_URL`, `IPN_SHARED_SECRET`, and confirm `RESEND_API_KEY` and `NETOPIA_API_KEY`.
4. Smoke test production: health, admin login, password-reset email link, legal save and reload, a test order.
5. Then, with the owner: each admin logs in once, check `admin_users.auth_user_id` has no NULL, rotate old passwords.

### Step 8: retire proven-dead code
Only now, one item at a time, each after a grep for zero references and a green build and e2e:
- the backup pages, the duplicate `info.tsx`, the unused legal service, the legacy login fallback, `/netopia/ipn`, the redundant `/kv/legal_pages_*` routes, the PHP/`.htaccess` leftovers, the stale `.env.example`, and the old root stub.
- The PDF generator is only retired if `invoice.tsx` is first shown not to need it.

## Needs the owner
- A `SUPABASE_ACCESS_TOKEN` (or a login on the machine). I will not deploy or change production without explicit approval.
- Confirm the production `SITE_URL` (`https://bluehand.ro`?) and where the frontend is hosted (Vercel, Netlify, other).
- Permission to apply the migration to the live DB.
- Decision on finding C3: server-side prices need the sizes/prices tables to be the source of truth.

## Verification
- `pnpm build` and `tsc` pass with no new errors after every step.
- e2e suite: `passed=N failed=0` after every step, compared with the Step 3 baseline.
- Negative tests per fix: an anon call to an admin route returns 401/403, `finalize-order` without payment is rejected, an unsigned IPN is rejected, an XSS payload renders inert.
- Production: the reset email link matches `SITE_URL`, the legal page persists after reload, and function logs show no errors.
