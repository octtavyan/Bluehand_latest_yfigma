# CLAUDE.md

Site de tablouri canvas personalizate. React + TypeScript, Vite, Tailwind, backend Supabase Edge Function (Hono).

## Reguli de lucru
- Nu șterge nimic până nu e dovedit end-to-end că este înlocuit sau neutilizat (grep cu zero referințe + build verde + e2e verde).
- Înlocuiește doar cu cod mai scurt și mai sigur.
- Nu modifica nimic până când fix-ul anterior nu e dovedit funcțional.
- Buclă per item: dovedește comportamentul curent -> adaugă îmbunătățirea lângă codul vechi -> dovedește end-to-end -> retrage codul vechi.
- Fără deploy, fără modificări în DB-ul de producție și fără ștergeri fără aprobare explicită.
- Autonomie: rezolvă, modifică și salvează singur dacă testele trec (`pnpm build` verde, `tsc` fără erori noi față de `e2e/tsc-baseline.txt`, e2e verde). Rulează tu verificările; nu cere utilizatorului să testeze. Raportează doar rezultatul final. Dacă un test pică, repară și reia; întreabă doar la blocaje reale sau la acțiunile care cer aprobare explicită (deploy, DB producție, ștergeri).
- Planuri: audit `plans/background-am-un-velvet-comet.md`, ordine de build `plans/background-am-un-reflective-thacker.md`.

## Backend
- Server LIVE: `src/app/supabase/functions/server/` (`index.tsx`, ~2800 linii).
- Slug funcție: `make-server-bbc0c500`. Project ref: `uarntnjpoikeoigyatao`.
- Config: `src/app/supabase/config.toml` (`verify_jwt = false`, webhook-urile sunt publice).
- ATENȚIE: `supabase/functions/server/` din rădăcină este un stub vechi (doar `index.tsx` și `kv_store.tsx`). Nu îl edita și nu îl deploya.
- Deploy: doar prin `scripts/deploy-edge.sh` (dry-run implicit, `--apply` rulează CLI-ul).

## Frontend
- Toate apelurile către server trec prin `serverFetch` din `src/app/lib/serverApi.ts` (trimite JWT-ul sesiunii admin, altfel anon key). Nu folosi `fetch` direct către edge server.

## Variabile de mediu (doar nume, niciun secret în repo)
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `IPN_SHARED_SECRET`, `NETOPIA_API_KEY`, `RESEND_API_KEY`, `SITE_URL`

## Comenzi
- `pnpm build` — build Vite.
- Tooling de verificare (tsc, e2e) trăiește în afara `src`: `tsconfig.check.json`, `e2e/`.
