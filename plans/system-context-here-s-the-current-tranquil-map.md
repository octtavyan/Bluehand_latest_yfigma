# FGO v1 -> v2 migration plan

## Context
Production invoicing runs on FGO API v1 (hash-in-body, PascalCase, `Success:false` on HTTP 200). FGO v2 (docs: https://api.fgo.ro/v2/docs/ghiduri/inceput-rapid) is REST/JSON with Bearer auth, snake_case, real HTTP statuses and `application/problem+json`. Goal: add v2 beside v1, prove it against the real FGO v2 Test environment, then allow a reversible Production cutover controlled only by server-side env vars. Production stays on v1 until explicitly approved.

Spec sections 1-10 (scope, used-operation list, mapping matrix, auth rules, schema targets, duplicate protection, redaction, first part of test plan) have NOT been provided yet; sections 11-13 (cutover, rollback, final report) have. This plan is derived from the code + public v2 docs and must be reconciled with sections 1-10 before any code change (Phase 0 gate). No v2 Test credentials exist yet.

Repo rules honoured (CLAUDE.md): add next to old code, prove e2e, retire nothing (v1 stays as the rollback path), no deploy/DB-production/deletes without approval, `pnpm build` + `tsc` vs `e2e/tsc-baseline.txt` (52 errors) + e2e green. Server code is `src/app/supabase/functions/server/` (never the root stub).

## How v1 works today (findings)
- Config: single KV key `fgo_settings` (`fgo.tsx:114`): `{enabled, environment:'test'|'production', test:{codUnic, cheiePivata, serie}, production:{...}, platformaUrl}`. UI: `src/app/components/admin/FgoConfigTab.tsx` (enable toggle, env radio, CUI / private key / series per env, platform URL, Save, Test connection). Routes `GET/POST /fgo/settings`, `POST /fgo/test` (`index.tsx:1165-1236`), all `full-admin`.
- Defects to fix on the way: `GET /fgo/settings` returns private keys in plaintext to the browser; POST saves the unvalidated body, no preserve-on-blank; Test connection only calls `GET /nomenclator/tipfactura` with no credentials (proves nothing about the key); no timeouts; `fgo.tsx:329-343` logs the full request (hash + customer PII) and full response; parse errors echo the raw body.
- Outbound v1 calls (base `https://api.fgo.ro/v1` or `https://api-testuat.fgo.ro/v1`, chosen only by `settings.environment`): `GET nomenclator/tipfactura` (test button), `POST factura/emitere` (real use), `POST factura/print` (`getInvoiceLink`, dead code, never called). Hash = uppercase SHA1(CodUnic + CheiePrivata + Client.Denumire).
- emitere body: `CodUnic, Hash, Text, Valuta:RON, TipFactura:"Factura", DataEmitere, Serie, VerificareDuplicat:true, ValideazaCodUnicRo(PJ), IdExtern=orderNumber, PlatformaUrl, Client{Denumire, CodUnic, NrRegCom, Email, Telefon, Tara:"ROMANIA", Judet, Localitate, Adresa, Tip, PlatitorTVA}, Continut[{Denumire, CodArticol:"CANVAS-<size>", Descriere, PretUnitar(gross/1.21, 2dp), UM:"BUC", NrProduse, CotaTVA:21}]`. Delivery cost is not invoiced. Result read from `Success && Factura{Numar,Serie,Link}`.
- Triggers of emission: payment completion x3 (`index.tsx` Netopia queue ~2076, IPN ~2291, `finalize-order` ~2484; fire-and-forget, errors swallowed), admin "Generează/Regenerează Factură" and auto-on-delivered (`AdminOrderDetailPage.tsx`), admin shipped email (`index.tsx:885-961`). `/invoice/sync` and the HTML invoice make no FGO call. Revolut webhook never invoices.
- Persistence: KV `fgo_invoice:<order>` `{invoiceNumber, invoiceSerie, invoiceLink, generatedAt}`; `invoice:<order>` local HTML; shipped-email path also writes `order:<order>.fgoInvoice*`. Failures are never persisted.
- Duplicate protection today: FGO `VerificareDuplicat+IdExtern`, a non-atomic KV read-then-write check, and a React `invoiceLoading` flag only on two buttons (not on auto-generate-on-delivered or view). Three payment paths can race.
- No `FGO_*` env vars, no redaction helper (`security.tsx` has none), no FGO tests (`e2e/` only has `settings-preserve.mjs`, plain Node, string-slices handlers out of `index.tsx`).

## v2 facts that drive the design (from the docs)
- Hosts: Test `https://api-testuat.fgo.ro`, Prod `https://api.fgo.ro`. Nomenclators (`/v2/nomenclatoare/*`) need no auth.
- Headers: `Authorization: Bearer fgo_api_v1...`, `Fgo-Cod-Unic` (digits only, no "RO"); `Fgo-Url-Platforma` mandatory on emit/cancel/storno/delete and must be registered in FGO (Setări eCommerce -> API). Key belongs to one firm; 403 `cod_unic_neasociat` on mismatch.
- `GET /v2/identitate` validates the key and returns `drepturi`, `expira_la`, `cautare_articol_dupa` (used to make Test connection meaningful).
- Errors: real 400/401/403/404/429/500/503, `application/problem+json`, branch on `type` + `status`; `validation_errors[]`; `motiv.cod` in {drept_lipsa, cod_unic_neasociat, factura_duplicata, stare_nepermisa}. Unknown properties/query params are 400 (strict).
- Emit response is only `{data:{serie, numar, stocuri}}` - NO link. PDF link needs a second call `POST /v2/facturi/{serie}/{numar}/genereaza-link-de-descarcare`.
- Duplicate check: `verificare_duplicat:true` + `id_extern` -> 400 `factura_duplicata`; explicitly NOT safe against simultaneous requests; if the response is lost, check via `GET /v2/facturi` before resending; never auto-resend while the first may be in flight.
- Numbers must be JSON numbers (string "123.45" is 400); `pret_unitar` and `cota_tva` max 4 decimals; `cota_tva` is a coefficient (0.21, not 21).

## Operation mapping (draft; to be reconciled with spec section 3)
| v1 (used) | v2 | Notes |
|---|---|---|
| `GET nomenclator/tipfactura` (test button) | `GET /v2/identitate` | Now actually verifies key + CUI; show rights, expiry, `cautare_articol_dupa`. |
| `POST factura/emitere` | `POST /v2/facturi` | Field map below. |
| (link returned inside emitere `Factura.Link`) | `POST /v2/facturi/{serie}/{numar}/genereaza-link-de-descarcare` | New second call to populate `fgoInvoiceLink`; failure must not lose the issued number. |
| (none; needed for lost-response recovery) | `GET /v2/facturi/{serie}/{numar}` and `GET /v2/facturi` (filter by id_extern if supported - verify in reference) | Used only in recovery/duplicate handling and tests. |
| `POST factura/print` (dead) | `genereaza-link-de-descarcare` | Same as above; dead v1 function is not migrated separately. |
| not used: anulare, stornare, stergere, incasare, trimitere-spv, awb, listfacturiasociate, articol/*, client/list, nomenclator/* | n/a | Out of scope unless spec section 2 lists them; they do not exist in BLUEHAND code today. |

Field map for emit: `CodUnic -> header Fgo-Cod-Unic` (strip RO/spaces); `Hash` dropped; `PlatformaUrl -> header Fgo-Url-Platforma`; `Serie -> serie`; `Valuta -> valuta`; `TipFactura "Factura" -> tip_factura "F"`; `DataEmitere -> data_emitere`; `IdExtern -> id_extern`; `VerificareDuplicat -> verificare_duplicat`; `Text`/`ValideazaCodUnicRo`/`NrRegCom`/`Telefon`/`PlatitorTVA` -> verify against the OpenAPI reference (some may have no v2 equivalent; document each as mapped / dropped / n-a). `Client.Denumire/CodUnic/Email/Adresa/Localitate -> client.denumire/cod_unic/email/adresa/localitate`; `Client.Tip PF|PJ -> client.tip PF|PJ`; `Tara "ROMANIA" -> tara "Romania"` (nomenclator name); `Judet` name -> `cod_judet` canonical code (B, IS, CJ...) via a static county-name->code map validated against `/v2/nomenclatoare/judete`. `Continut[] -> articole[]`: `CodArticol -> cod_articol`, `Denumire -> denumire`, `UM -> um`, `NrProduse -> nr_produse`, `PretUnitar -> pret_unitar`, `CotaTVA 21 -> cota_tva 0.21`. Behaviour preserved: delivery still not invoiced (flag to owner as a pre-existing gap, do not change silently).

## Implementation plan
**Phase 0 - gate.** Receive spec sections 1-10 and v2 Test credentials; reconcile matrix, schema targets and test plan with this draft. Pull the v2 OpenAPI reference (Scalar page) to confirm each field. Nothing is changed before this.

**Phase 1 - characterize v1 (no behaviour change).** Add `e2e/fgo-v1-characterization.mjs` with a mocked FGO fetch that records today's emit request/response handling and the settings routes, so v1 regressions are detectable. Record baseline: `pnpm build`, tsc vs baseline, existing e2e.

**Phase 2 - shared safety layer (benefits v1 and v2).** New server module(s) next to `fgo.tsx` (Node-importable so `e2e/` can load them directly rather than string-slicing):
- `fgo-redact.tsx`: `redactSecrets()` masking Bearer tokens, `Authorization`, `Hash`, `CheiePrivata/cheiePivata`, `api_key`-like fields and the configured key value itself; applied to every log line and every error/`message` returned. Stop logging full request bodies and raw response bodies (log status, type, trace id, `Server-Timing`/`x-fapi-interaction-id` only).
- Atomic claim `fgo-claim`: insert-if-absent on `fgo_lock:<order>` (kv table key is PK, so a conflicting insert is the atomic primitive) with a stale-lock timeout, wrapped around both emission paths (`/invoice/generate` `index.tsx:1337`, shipped email `:893`). Order of operations: claim -> check `fgo_invoice:<order>` -> emit -> persist -> release; on lost response keep the claim and persist state `unknown` for reconciliation instead of resending.
- Persist failure state `fgo_invoice_error:<order>` (code, redacted message, apiVersion, time) so failures are visible in admin and in the report.
- Settings: `GET /fgo/settings` returns masked keys; `POST` validates shape and preserves the stored key on blank/masked value (copy the Cloudinary pattern at `index.tsx:153-195`); add a case to a new `e2e/fgo-settings-preserve.mjs`. `POST /fgo/test` must use stored (not posted) secrets unless a new value is explicitly typed.

**Phase 3 - v2 adapter beside v1.**
- `fgo-v2.tsx`: `buildHeaders`, `mapOrderToV2Invoice` (map above, number coercion, county code map, `cota_tva` coefficient), `v2Request` with `AbortController` timeout, JSON content-type enforcement, problem+json parser returning `{ok:false, status, type, motivCod, validationErrors(redacted), traceId}`, no automatic retry on emit, bounded retry honouring `Retry-After` on 429/503 for reads only, malformed-response handling (non-JSON, missing `data.serie/numar`, empty body, HTML error page) that never throws and never echoes the raw body.
- `fgo-client.tsx`: one interface `{testConnection, issueInvoice, getInvoiceLink, getInvoice}` with v1 (existing `fgo.tsx` logic, untouched) and v2 implementations. `generateInvoice` in `fgo.tsx` delegates through the interface so callers in `index.tsx` do not change. Result keeps today's shape `{success, invoiceNumber, invoiceSerie, invoiceLink, message}` plus `apiVersion`.
- Version selection (server-side only, spec section 11): Production uses v1 unless `FGO_PRODUCTION_API_VERSION==="v2"` AND `FGO_V2_PRODUCTION_ENABLED==="true"`; any other/missing value = v1. Test environment selection is an open question (below); production must never reach v2 during testing.
- Settings schema (additive, keeps all current settings so rollback needs no migration): per environment keep `codUnic`, `serie`, `cheiePivata` (v1) and add `apiKeyV2` (secret, masked), keep `platformaUrl` (becomes the registered `Fgo-Url-Platforma`), `enabled`, `environment`. Read-only display of last `identitate` result (rights, expiry, `cautare_articol_dupa`).
- `FgoConfigTab.tsx`: masked key fields with "leave blank to keep", v2 key input, Test connection shows identity/rights result or the redacted problem+json reason (drept_lipsa, cod_unic_neasociat, unauthenticated). No frontend changes needed for cutover/rollback.
- Frontend duplicate-submission: single in-flight ref guard (not just state) around Generate/Regenerate, auto-generate-on-delivered and view in `AdminOrderDetailPage.tsx`; fix the stale `generatedInvoiceUrl` / `invoiceUrl='generated'` handling noted in that file.

**Phase 4 - tests (classified REAL FGO TEST / LOCAL UNIT TEST / MOCKED FAILURE-PATH TEST / NOT EXECUTED).**
- LOCAL UNIT: field mapping snapshots, county/country/VAT/number formatting, version-selector truth table for the two env vars (production defaults to v1 for every combination except both set), header builder (no `Hash`, digits-only CUI), redaction (secret-bearing error payloads, Bearer, configured key), claim lock concurrency (N parallel claims -> exactly one winner), settings preserve/mask.
- MOCKED FAILURE-PATH: 400 validation, 400 `factura_duplicata`, 401, 403 `drept_lipsa` / `cod_unic_neasociat`, 404, 415, 429+Retry-After, 500, 503, timeout, abort, non-JSON/HTML/empty/truncated body, 200 without `data`, lost response after emit (must not resend), error payload containing the key (must be redacted in logs and returned message), duplicate browser submission (double POST -> single FGO call).
- REAL FGO TEST (needs v2 Test creds): `GET /v2/identitate`; `POST /v2/facturi` PJ and PF customers, with and without delivery-less lines, RON; `genereaza-link-de-descarcare`; `GET /v2/facturi/{serie}/{numar}`; duplicate emit with same `id_extern` -> `factura_duplicata`; wrong CUI header -> `cod_unic_neasociat`; invalid key -> 401; invalid payload -> 400 with redacted `validation_errors`. Every used operation must pass before cutover is approved. Anything not run is reported NOT EXECUTED with the reason.
- Harness: plain Node scripts in `e2e/` (matching existing style), outputting a machine-readable results file in `e2e/` (outside `src`) used by the final report. Real-FGO scripts read creds only from environment, never from the repo, and refuse to run against `api.fgo.ro`.

**Phase 5 - verification gates.** `pnpm build`; `pnpm exec tsc -p tsconfig.check.json | grep "error TS"` vs `e2e/tsc-baseline.txt` ignoring line numbers (no new errors; note the server dir is excluded from tsc so server modules need their own check, e.g. `deno check` if available or Node import in tests); all e2e scripts; grep the built bundle and every API response for credential patterns (no browser-visible secrets).

**Phase 6 - deploy and cutover (separate approvals).**
1. Deploy of the new code with defaults (both env vars unset => v1 everywhere): `scripts/deploy-edge.sh --apply` is pre-authorised after green gates; then run the post-deploy checks from Guidelines.md (`/fgo/settings`, `/email/settings`, `/fgo/settings` etc. anon -> 401/403; `/health`, `/cart/*`, `/orders/generate-number`, `/payment-gateway/settings` -> 200) and confirm production behaviour unchanged (still v1). Do not claim deploy done without the CLI and `SUPABASE_ACCESS_TOKEN` (request once via `create_supabase_secret`).
2. Cutover (needs explicit owner approval, not covered by the standing deploy authorisation): set `FGO_PRODUCTION_API_VERSION=v2` and `FGO_V2_PRODUCTION_ENABLED=true` as Supabase function secrets; prerequisites: all Test operations passed, production v2 key generated (Premium+), production `Fgo-Url-Platforma` registered, series exists in production registry. First live invoice verified manually by owner.
3. Rollback: set `FGO_V2_PRODUCTION_ENABLED=false` (or `FGO_PRODUCTION_API_VERSION=v1`); no redeploy, no frontend change, no settings migration; invoices already issued via v2 stay valid and are tagged `apiVersion` in `fgo_invoice:<order>`. Rollback is exercised in a mocked test and documented.

**Phase 7 - final report** (spec section 13): per-operation matrix, each test result classified into the four categories, explicit confirmations: no credential is browser-visible (response + bundle scan evidence), Production remained on v1 throughout testing (selector test + config evidence), and the redaction / malformed-response / duplicate-submission coverage.

## Critical files
- `src/app/supabase/functions/server/fgo.tsx` (v1 stays; `generateInvoice` delegates), new `fgo-v2.tsx`, `fgo-client.tsx`, `fgo-redact.tsx`, claim helper
- `src/app/supabase/functions/server/index.tsx` (settings routes ~1165-1236, `/invoice/generate` ~1328-1433, shipped email ~885-961)
- `src/app/components/admin/FgoConfigTab.tsx`, `src/app/pages/admin/AdminOrderDetailPage.tsx`
- Reuse: Cloudinary masked-settings pattern (`index.tsx:153-195`), `route-policy.tsx`/`guard.tsx` access classes, `security.tsx` helpers, `scripts/deploy-edge.sh`, `serverFetch` in `src/app/lib/serverApi.ts`
- New tests in `e2e/` (+ keep `e2e/settings-preserve.mjs` green)

## Open questions / assumptions to confirm
1. How should the Test environment pick v1 vs v2 while Production stays on v1? Assumption: `environment==='test'` uses v2 as soon as `apiKeyV2` is saved for test, otherwise v1; production strictly follows the two env vars.
2. v2 Test credentials (CUI, API key, registered platform URL, series) are required for Phase 4 real tests - to be supplied via admin settings or env, never committed.
3. Whether delivery cost should be invoiced in v2 (v1 omits it) - default: keep parity.
4. Whether v1 PascalCase fields without an obvious v2 equivalent (`Text`, `NrRegCom`, `Telefon`, `PlatitorTVA`) must be preserved - resolve with the OpenAPI reference and spec section 3/5.
