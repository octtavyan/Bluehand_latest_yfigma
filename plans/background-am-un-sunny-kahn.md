# Deploy plan

## Context
The redesign (canvas page, PageHero, HomePage, admin password reset, LegalContent) is written but untested in a browser. Password reset and saving legal pages need the Supabase edge function redeployed, and the server needs `SITE_URL` set. The frontend also needs a production build and publish.

## Findings
- Edge function slug: `make-server-bbc0c500`, project ref `uarntnjpoikeoigyatao`, `verify_jwt = false` (`src/app/supabase/config.toml`).
- The current function source is `src/app/supabase/functions/server/` (has `password-reset.tsx`, the legal routes in `index.tsx` ~L2581/2597, and the guard/security/rate-limit modules).
- `supabase/functions/server/` at the repo root is an older, incomplete copy (no `password-reset.tsx`). Deploying from it would silently ship the old code.
- `supabase` CLI is not installed. Node 22 and npm are available. There is no `.figma/make/deploy` file and no Vercel/Netlify config. The only build script is `vite build` (output in `dist/`).
- Server env vars: `SITE_URL` (defaults to `https://bluehand.ro`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `IPN_SHARED_SECRET`, `RESEND_API_KEY`, `NETOPIA_API_KEY`.

## Steps
1. Run `pnpm install` and `pnpm build`. Fix any compile errors, since only esbuild syntax checks have been done so far.
2. Smoke-test the build locally with `vite preview`: canvas page (desktop and mobile), home, Printuri/Canvas filters, legal pages, admin forgot/reset pages.
3. Deploy the edge function (needs user credentials):
   - Use `npx supabase@latest functions deploy make-server-bbc0c500 --project-ref uarntnjpoikeoigyatao --no-verify-jwt`, run from a directory where `supabase/functions/make-server-bbc0c500` points to the `src/app/supabase/functions/server` code. This may need a temporary copy or symlink to that layout, and the root `supabase/functions/server` copy must not be used.
   - Requires `SUPABASE_ACCESS_TOKEN` (or an interactive `supabase login`).
4. Set the secret: `supabase secrets set SITE_URL=https://bluehand.ro --project-ref uarntnjpoikeoigyatao`. Confirm that `RESEND_API_KEY` is already set, since the reset emails depend on it.
5. Apply the pending migration `20261018_security_hardening.sql` if it has not been applied yet.
6. Publish the frontend `dist/`. The target is unknown (see open questions).
7. Verify against production: request an admin password reset and confirm the email link points to `SITE_URL`. Save and reload the Terms and GDPR pages. Check the function logs.

## Open questions for the user
- Where is the frontend hosted (Vercel, Netlify, Figma Make publish, or other)? There is no config in the repo.
- Provide a `SUPABASE_ACCESS_TOKEN`, or log in on the machine. Also confirm that `https://bluehand.ro` is the right `SITE_URL`.
- Confirm that overwriting the live edge function and applying the migration to the production project is OK.

## Verification
`pnpm build` passes. After the deploy, the reset email arrives with a correct link. The legal page save persists after a reload. Function logs show no errors.
