# Plan: remaining work for BlueHand Canvas overhaul

## Context
Cleanup, security code and the first refactors are done and verified (tsc clean, e2e 18/18 in `_tools/e2e`, `_tools/tsc`). The user's last two messages repeated the old background text with no new request, so the plan covers only what is still open.

## Done
- Dead code, docs, debug routes and logs removed; unused locals removed; `"Supabase": "*"` is gone from `package.json`.
- `supabaseDataService.ts` split into `lib/data/*`; `AdminContext.tsx` 2085 -> 686 lines (`context/admin/*`), `useAdmin()` API unchanged.
- Client uses `/auth/login`, `/admin/users`, `serverFetch`, uuid order insert; legacy fallback until the edge function is deployed.
- Edge auth, guards and `20261018_security_hardening.sql` written and tested locally (not deployed).

## Step 0: make tooling durable
`_tools/` keeps getting wiped by environment resets. Rebuild the Playwright e2e suite and the tsc project under `/workspaces/default/code/e2e/` (outside `src`, so it is not bundled), then use that path everywhere below instead of `_tools/`. Also investigate the ~30 type errors from the last tsc config (CartContext `availableSizes`, `OrderNote.author`, `OrderItem.deliveryCity`, `context/admin/catalogActions.ts` setState typing) before refactoring.

## Remaining (recommended order)
1. **Tests before refactor**: add e2e for card payment start/return (`/netopia/start-payment-v4`, payment-success), invoice actions and AWB in AdminOrderDetail, using the fake edge in `_tools/e2e/tests/fixtures.ts`.
2. **Split large pages**, one at a time, e2e + `npx tsc -p _tools/tsc` after each: `CheckoutPage` (1070), `AdminOrdersPage` (1066), `AdminOrderDetailPage` (1013), `PersonalizedCanvasPage` (904), `TablouriCanvasPage` (867), `AdminSettingsPage` (819). Extract hooks and sub-components; no behaviour change.
3. **Owner rollout (outside sandbox)**: deploy edge function; each admin logs in once; check `admin_users.auth_user_id` has no NULL; confirm `orders` column names vs live schema; run the SQL; rotate old passwords; then remove the client-side clients sync in `addOrder` and the legacy login fallback.
4. **Unfixed server risks** to decide on: browser-sent payment amount, `finalize-order` without payment verification, unsigned Netopia IPN without `IPN_SHARED_SECRET`.

## Verification
`/workspaces/default/_tools/e2e/run.sh` ends with `passed=N failed=0`; `cd _tools/tsc && npx tsc -p .` prints nothing; `npm test` in `_tools/sec` is gone with the reset, so rebuild it if server code changes again.
