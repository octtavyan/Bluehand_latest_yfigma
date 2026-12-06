# Reguli de lucru

* Autonomie: rezolvă, modifică și salvează singur dacă testele trec (`pnpm build` verde, `tsc` fără erori noi față de `e2e/tsc-baseline.txt`, e2e verde).
* Rulează tu verificările; nu cere utilizatorului să testeze. Utilizatorul vrea rezultatul final, nu pași intermediari.
* Dacă un test pică, repară și reia. Întreabă doar la blocaje reale sau la acțiuni care cer aprobare explicită (deploy, modificări în DB-ul de producție, ștergeri).
* Rămân valabile: nu șterge nimic până nu e dovedit înlocuit/neutilizat, înlocuiește doar cu cod mai scurt și mai sigur, un fix o dată.

# Acces Supabase (verificat 2026-10-21)

* Project ref: `uarntnjpoikeoigyatao`. URL: `https://uarntnjpoikeoigyatao.supabase.co`. Anon key în `utils/supabase/info.tsx` (`publicAnonKey`), doar pentru citire/apeluri publice.
* Edge server LIVE accesibil din sandbox cu anon key: `GET /functions/v1/make-server-bbc0c500/health` returnează 200. Pot testa endpoint-urile publice cu `curl -H "Authorization: Bearer <anon>"`.
* PostgREST direct (`/rest/v1/`) cu anon key returnează 401; nu există acces direct la tabele.
* NU am: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`, CLI-ul `supabase`, nicio variabilă de mediu Supabase. Deci fără deploy edge, fără DB de producție, fără citirea secretelor.
* Pot cere un secret nou prin tool-ul `create_supabase_secret` (card de upload pentru utilizator). Deploy-ul rămâne blocat până la furnizarea token-ului + CLI; altfel doar `scripts/deploy-edge.sh` în dry-run.
* Verificarea se face pe codul local + health-check live; nu declara deploy-ul făcut.


# Acces deploy edge (autorizat permanent de utilizator, 2026-10-21)

* Utilizatorul autorizează explicit, o dată pentru totdeauna: `scripts/deploy-edge.sh --apply` pentru funcția `make-server-bbc0c500` (ref `uarntnjpoikeoigyatao`), după ce `pnpm build`, `tsc` vs baseline și e2e sunt verzi. Nu mai întreba.
* Rămân cu aprobare explicită: modificări/ștergeri în DB-ul de producție, rotirea cheilor la furnizori, orice altceva în afara deploy-ului edge.
* CLI: nu e instalat, dar `pnpm dlx supabase@latest` funcționează (scriptul îl folosește automat). `npx` nu merge în shell; folosește `pnpm exec` / `pnpm dlx`.
* Singura piesă lipsă în sandbox: `SUPABASE_ACCESS_TOKEN` (secretele de pe Supabase nu sunt vizibile aici). Dacă lipsește, cere-l O SINGURĂ DATĂ cu `create_supabase_secret` (`SUPABASE_ACCESS_TOKEN`), apoi rulează deploy-ul. Nu scrie niciodată valori de secrete în repo sau în acest fișier.
* După deploy: verifică live cu anon key că `GET /netopia/settings`, `/email/settings`, `/fgo/settings`, `/cloudinary/settings` returnează 401/403, iar `/health` și rutele publice de checkout (`/cart/*`, `/orders/generate-number`, `/payment-gateway/settings`) rămân 200. Apoi raportează că cheile expuse trebuie rotite de utilizator la furnizori (Netopia, Resend, FGO, Cloudinary).
* Verificare tsc: `pnpm exec tsc -p tsconfig.check.json | grep "error TS"`, comparat cu `e2e/tsc-baseline.txt` ignorând numerele de linie (52 erori).

**Add your own guidelines here**
<!--

System Guidelines

Use this file to provide the AI with rules and guidelines you want it to follow.
This template outlines a few examples of things you can add. You can add your own sections and format it to suit your needs

TIP: More context isn't always better. It can confuse the LLM. Try and add the most important rules you need

# General guidelines

Any general rules you want the AI to follow.
For example:

* Only use absolute positioning when necessary. Opt for responsive and well structured layouts that use flexbox and grid by default
* Refactor code as you go to keep code clean
* Keep file sizes small and put helper functions and components in their own files.

--------------

# Design system guidelines
Rules for how the AI should make generations look like your company's design system

Additionally, if you select a design system to use in the prompt box, you can reference
your design system's components, tokens, variables and components.
For example:

* Use a base font-size of 14px
* Date formats should always be in the format “Jun 10”
* The bottom toolbar should only ever have a maximum of 4 items
* Never use the floating action button with the bottom toolbar
* Chips should always come in sets of 3 or more
* Don't use a dropdown if there are 2 or fewer options

You can also create sub sections and add more specific details
For example:


## Button
The Button component is a fundamental interactive element in our design system, designed to trigger actions or navigate
users through the application. It provides visual feedback and clear affordances to enhance user experience.

### Usage
Buttons should be used for important actions that users need to take, such as form submissions, confirming choices,
or initiating processes. They communicate interactivity and should have clear, action-oriented labels.

### Variants
* Primary Button
  * Purpose : Used for the main action in a section or page
  * Visual Style : Bold, filled with the primary brand color
  * Usage : One primary button per section to guide users toward the most important action
* Secondary Button
  * Purpose : Used for alternative or supporting actions
  * Visual Style : Outlined with the primary color, transparent background
  * Usage : Can appear alongside a primary button for less important actions
* Tertiary Button
  * Purpose : Used for the least important actions
  * Visual Style : Text-only with no border, using primary color
  * Usage : For actions that should be available but not emphasized
-->
