# Execution plan: build the approved audit plan

Source of truth for findings and the full step list: `plans/background-am-un-velvet-comet.md`. This file is the build order.

## Context
The audit is done and approved. Nothing has been changed, deleted or deployed yet. The owner's rules: delete nothing until proven replaced or unused, replace only with shorter and safer code, change nothing until the previous fix is proven working. Loop for every item: prove current behaviour, add the improvement next to the old code, prove it end to end, retire the old code only after a zero-reference grep.

## Build order (stop and report after each step)

1. **CLAUDE.md** at `/workspaces/default/code/CLAUDE.md`: the rules above, the live server path `src/app/supabase/functions/server/`, slug `make-server-bbc0c500`, project ref `uarntnjpoikeoigyatao`, the warning that root `supabase/functions/server/` is a stale stub, the `serverFetch` rule (`src/app/lib/serverApi.ts`), env var names with no secrets committed.
2. **scripts/deploy-edge.sh**: dry-run by default; copies the real server and `config.toml` to a temp `supabase/functions/make-server-bbc0c500/` and calls the CLI only with an explicit `--apply`. Does not deploy.
3. **Baseline**: run `pnpm build` and `tsc`; rebuild e2e under `e2e/` (outside `src`); record results as the reference.
4. **Contract fixes (frontend)**: admin raw `fetch` to `serverFetch`, one file at a time (list in audit B1); invoice `accessToken` link; `ordersService` column map. Re-run build, `tsc` and e2e after each file.
5. **Security hardening (server, additive)**: finalize-order verification, server-side price check, fail-closed IPN secret, DOMPurify for legal and blog HTML, debug route and cart limits, `ProtectedRoute` session check, CORS, log scrubbing. Each with a negative test.
6. **Server shrink**: shared service client, dedupe order creation, split `index.tsx` into route modules, behaviour-preserving.
7. **Deploy**: needs the owner (Supabase token, `SITE_URL`, migration approval). Not run without explicit approval.
8. **Retire dead code**: one item at a time, after a zero-reference grep and a green build and e2e.

## Boundaries for this session
- Execute Steps 1 to 3 first, then pause for a go-ahead before any code change in Step 4.
- No deploy, no production DB change, no deletions.

## Verification
- `pnpm build`, `tsc`, e2e: no new failures versus the Step 3 baseline after every step.
- Negative tests per security fix: anon call to admin route gives 401/403, unpaid finalize rejected, unsigned IPN rejected, XSS payload inert.
