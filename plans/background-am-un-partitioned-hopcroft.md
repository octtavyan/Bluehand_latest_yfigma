# Minimum admin/security fixes (quick list)

## Context
The owner wants only the smallest set of fixes from the audit (`background-am-un-velvet-comet.md`) so the site is safe and the admin keeps working. This means security, the admin-to-server contract, and old code that is itself a risk. It does not include a refactor, a server split, or a general cleanup. The working rules still apply: prove it, add the new code next to the old, prove it end to end, then retire the old code. No deploy, no production DB change and no deletions without approval.

## Must fix (in this order)

### 1. Admin calls must send the admin JWT (audit B1) - breaks the admin if skipped
Once the guard is deployed, the admin screens that send `publicAnonKey` get 401/403. Switch raw `fetch` to `serverFetch` (`src/app/lib/serverApi.ts:13-24`) in these files, one at a time:
`AdminSettingsPage.tsx`, `EmailConfigTab.tsx`, `EmailDomainChecker.tsx`, `FgoConfigTab.tsx`, `CloudinaryConfigTab.tsx`, `PipedreamConfigTab.tsx`, `AdminUsersPage.tsx:57`, `AdminOrdersPage.tsx:182`, `orderActions.ts:89`, `AdminOrderDetailPage.tsx` (243, 359, 451).
Extra care for `CloudinaryConfigTab`: the GET is masked for non-full-admins, so saving must not overwrite `apiKey` with the mask.
Check: `grep -rn publicAnonKey src/app/pages/admin src/app/components/admin` finds no admin-route calls, and the build is green.

### 2. Money and orders (audit C1-C3) - the highest risk
- `POST /netopia/finalize-order` (`index.tsx:2453`): only create or mark the order paid when a verified IPN or `netopia/status` record exists for that order. Reject otherwise. Negative test: a call with no payment is rejected.
- IPN secret (`webhook.tsx:30`): fail closed. If `IPN_SHARED_SECRET` is unset, reject. Negative test: an unsigned IPN is rejected.
- Server-side price: recompute the total from the DB sizes/products tables and compare with the client total. **This needs the owner's decision.** It is only safe if those tables are the source of truth. If not, leave it for later, because finalize-order verification already blocks the "paid for free" case.

### 3. Stored XSS (audit C4)
Replace the blocklist sanitizer in `LegalContent.tsx:29-41` with DOMPurify. Apply it in `BlogPostPage.tsx:143` and the admin blog preview. Negative test: an `java&#10;script:` payload renders inert.

### 4. Public write routes (audit C5)
- Remove or gate `POST /debug/log-payment-return`. It writes unbounded KV keys.
- Cart routes: use `crypto.randomUUID()` for session ids instead of `Date.now()` + `Math.random`, and add a basic rate limit and TTL.

### 5. Admin session (audit B5, C6)
- `ProtectedRoute`: also check `supabase.auth.getSession()`, not only the localStorage `admin_current_user`.
- Legacy plaintext login fallback (`AdminContext.tsx:392-396`, `adminUsers.ts:29-76`) reads the `password` column through the anon client. **Retire it last**, after each admin has logged in once through `/auth/login` and `admin_users.auth_user_id` has no NULL. Then rotate the old passwords.

### 6. Rollout (needs the owner)
1. Back up the DB, then apply `src/app/supabase/migrations/20261018_security_hardening.sql`.
2. Run `bash scripts/deploy-edge.sh --apply` (SUPABASE_ACCESS_TOKEN needed).
3. Set secrets: `SITE_URL`, `IPN_SHARED_SECRET`. Confirm `RESEND_API_KEY` and `NETOPIA_API_KEY`.
4. Smoke test: health, admin login, every admin tab, password-reset email link, legal save and reload, one test order.

## Safe quick removals (optional, only after a zero-reference grep and a green build)
`PersonalizedCanvasPage.backup.tsx`, `HomePage.backup.tsx`, the duplicate `utils/supabase/info.tsx`, the stale `.env.example`, `php-files/` and `server-deploy/` leftovers.

## Skipped on purpose (not needed for safety now)
Server split and shared client, dedupe of order creation, CORS narrowing, log scrubbing (do PII-only logs if time allows), invoice `accessToken` link and the `ordersService` column map (functional bugs, not security, so do them after the items above), and removal of `/netopia/ipn` and `/kv/legal_pages_*`.

## Verification
- `pnpm build` passes and `tsc` stays at the 52 baseline errors (`e2e/tsc-baseline.txt`) after every item.
- e2e passes with no regressions against the baseline.
- Negative tests: anon call to an admin route returns 401/403, unpaid finalize is rejected, unsigned IPN is rejected, XSS payload is inert.
- Production: every admin tab loads and saves, a card order test passes, function logs show no errors.
