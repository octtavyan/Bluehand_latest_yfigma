# Build: Steps 1-3 of the approved execution plan

Full findings: `plans/background-am-un-velvet-comet.md`. Build order: `plans/background-am-un-reflective-thacker.md`.

## Context
The audit and execution plan are approved. Nothing has been changed yet. This session builds Steps 1-3 only, then pauses before any code change in Step 4. No deploy, no production DB change, no deletions.

## Steps
1. Create `CLAUDE.md`: working rules, live server path `src/app/supabase/functions/server/`, slug `make-server-bbc0c500`, ref `uarntnjpoikeoigyatao`, stale root stub warning, `serverFetch` rule (`src/app/lib/serverApi.ts`), env var names only (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `IPN_SHARED_SECRET`, `NETOPIA_API_KEY`, `RESEND_API_KEY`, `SITE_URL`).
2. Create `scripts/deploy-edge.sh`: stages the real server plus `src/app/supabase/config.toml` into a temp `supabase/functions/make-server-bbc0c500/`; dry-run by default; the CLI runs only with `--apply`.
3. Baseline: `pnpm build` (the only script today). There is no `tsc`, `tsconfig` or Playwright installed, so add them as dev tooling under `e2e/` and a standalone tsconfig, outside `src`. Record build, tsc and e2e results as the reference.

## Verification
- `bash scripts/deploy-edge.sh` prints the staged files and deploys nothing.
- `pnpm build` passes; tsc and e2e baselines recorded in the report.
