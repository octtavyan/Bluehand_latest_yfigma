# Execution of minimum admin/security fixes

## Context
The owner accepted `plans/background-am-un-partitioned-hopcroft.md` (smallest set of fixes from the audit `background-am-un-velvet-comet.md`). This file is the execution order for the current session. Working rules from `CLAUDE.md` apply: prove current behavior, add the new code next to the old, prove end to end, then retire the old. No deploy, no production DB change, no deletions without explicit approval.

## Order of work (one item at a time, next starts only after the previous is proven)
1. **Admin calls to `serverFetch`** (B1): `AdminSettingsPage`, `EmailConfigTab`, `EmailDomainChecker`, `FgoConfigTab`, `CloudinaryConfigTab` (do not save the masked `apiKey`), `PipedreamConfigTab`, `AdminUsersPage:57`, `AdminOrdersPage:182`, `orderActions.ts:89`, `AdminOrderDetailPage` (243, 359, 451). Reuse `src/app/lib/serverApi.ts`. Check: no `publicAnonKey` on admin routes, `pnpm build` green, tsc still at the 52 baseline.
2. **Money/orders** (C1-C3): `finalize-order` (`index.tsx:2453`) requires a verified IPN/status record; IPN secret (`webhook.tsx:30`) fails closed. Server-side price recompute is skipped unless the owner confirms the DB tables are the source of truth.
3. **Stored XSS** (C4): DOMPurify replaces the blocklist in `LegalContent.tsx:29-41`; applied in `BlogPostPage.tsx:143` and the admin blog preview.
4. **Public write routes** (C5): remove or gate `POST /debug/log-payment-return`; cart session ids via `crypto.randomUUID()` plus basic rate limit and TTL.
5. **Admin session** (B5, C6): `ProtectedRoute` also checks `supabase.auth.getSession()`. The legacy plaintext login fallback is retired last, only after the owner confirms every admin has logged in via `/auth/login`.
6. **Rollout** (migration `20261018_security_hardening.sql`, `scripts/deploy-edge.sh --apply`, secrets): owner-run only, not done by me.

Optional quick removals (backup pages, duplicate `utils/supabase/info.tsx`, stale `.env.example`, `php-files/`, `server-deploy/`) only after a zero-reference grep and a green build, and with approval.

## Verification
- `pnpm build` green and tsc at the 52 baseline errors after each item.
- e2e with no regressions; negative tests: anon call to admin route gives 401/403, unpaid finalize rejected, unsigned IPN rejected, XSS payload inert.
