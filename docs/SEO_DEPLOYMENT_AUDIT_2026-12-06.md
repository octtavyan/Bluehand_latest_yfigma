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
