# BlueHand SEO and deployment audit
**Date:** 2026-12-06  
**Repository:** `octtavyan/Bluehand_latest_yfigma`  
**Working branch:** `seo-safe-improvements`  
**Scope:** Read-only source and live-site audit. No production changes.

## Confirmed source state
- `.figma/make/site.json` already declares Romanian (`language: "ro"`) and has a Romanian title and description.
- `vite.figma.config.ts` contains a Figma site-configuration plugin that replaces the `<!-- figma:lang -->` placeholder using that language setting.
- `public/robots.txt` already exists. It allows general crawling, disallows admin/cart/checkout-related paths, and advertises `https://bluehand.ro/sitemap.xml`.
- `public/sitemap.xml` already exists and currently contains 56 URL entries. It includes core pages, blog posts, and generated `/produs/unsplash-...` URLs.
- `scripts/generate-sitemap.mjs` and `scripts/prerender.mjs` exist. The package script `build:seo` runs the sitemap generator, a standard Vite build, then Playwright prerendering.
- The standard `build` script instead uses `vite.figma.config.ts`. These are two distinct build paths and should not be switched without confirming the actual deployment target.
- No `.github/workflows` directory was found in the repository root, so no GitHub Actions deployment workflow is currently evident.

## Confirmed live-site discrepancies from the previous public crawl
- The live homepage and a sample product page were crawlable and returned Romanian page content.
- Their delivered HTML declared `lang="en"`, despite the source Figma site configuration declaring Romanian.
- Live `/robots.txt` and `/sitemap.xml` returned Not Found on both www and non-www hosts in the previous check.
- A sample live product page exposed a crawler-visible price of `0.00 lei` and did not expose its available variant values in the extracted text.

## Interpretation
The source repository already contains robots and sitemap assets, so creating duplicate files is not the fix. The discrepancy between source assets and live HTTP responses points to a build/publish/hosting-path mismatch or a stale deployment. Likewise, the language mismatch suggests the live HTML is not being produced by the same configured build path, or that the published output is stale.

## Safe next steps
1. Identify the exact publishing path currently serving `bluehand.ro` (Figma Make publish, Vercel, or another host) and confirm its build command/output directory.
2. Build the correct production artifact from this repository without touching Supabase or payment services.
3. Test the built artifact locally: HTML language, canonical/meta tags, robots, sitemap XML validity, and key route rendering.
4. Only then publish to a preview/staging URL and re-check crawler responses.
5. Investigate product price rendering separately. Do not hard-code a price or change variant/cart/checkout calculations; derive the crawler-visible offer from the same authoritative purchasable variant data.

## Explicitly out of scope
No changes to Netopia, payment webhooks, invoices, Supabase data/RLS/auth, customer/order data, cart or checkout logic, production hosting settings, or deployment.

## Additional build-pipeline findings (confirmed from source)
- `index.html` intentionally contains Figma placeholders: `<!-- figma:lang -->` and `<!-- figma:title -->`.
- `vite.figma.config.ts` loads `.figma/make/site.json` and replaces those placeholders during the Figma-specific build.
- The package's default `build` command uses `vite.figma.config.ts`.
- The separate `build:seo` command runs `vite build` with the default `vite.config.ts`, then Playwright prerendering. It does **not** use the Figma-specific config. Therefore this command does not apply the Figma language/title placeholder transformation. It also must not be assumed to reproduce the Figma Make published artifact.
- The standard `vite.config.ts` does include React and Tailwind and optionally replaces the canonical site host via `VITE_SITE_URL`.
- The Figma-specific config includes the site configuration plugin; it emits a generated `robots.txt` only when `.figma/make/site.json` sets `robots.index=false`. Current site config omits that property, so this plugin itself emits no robots file. The repository's `public/robots.txt` is a separate asset.
- The sitemap generator optionally fetches blog slugs from Supabase using the public anon key and can add Unsplash photo URLs as `/produs/unsplash-...` entries. The current generator defaults to zero Unsplash entries unless explicitly passed `--unsplash=N`. Do not add Unsplash-only entries to a production sitemap unless those URLs are genuine, indexable product landing pages.
- The previous audit's 56 sitemap URLs came from the existing checked-in XML; the generator's default output and the checked-in sitemap may therefore differ.

## Revised conclusion
The live discrepancy cannot yet be attributed to one cause. The source has both a Figma-specific build path and a separate SEO/prerender build path, and the SEO build does not preserve the Figma placeholder processing. The next step is to identify how Figma Make imports/publishes GitHub changes and to build a non-production preview with the correct config. Do not change the live host or DNS as part of this step.
