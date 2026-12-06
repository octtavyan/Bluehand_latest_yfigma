-- =====================================================================
-- BlueHand Canvas - security hardening (RLS, grants, client trigger)
-- =====================================================================
-- RUN ORDER (see the owner runbook):
--   1. Deploy the new edge function.
--   2. Every admin logs in once (creates their Supabase Auth user, stores
--      auth_user_id and replaces the plaintext password with a hash).
--   3. Run THIS script (SQL editor, as the postgres role). Steps are
--      independent DO blocks / statements and the whole file is idempotent;
--      any step can be re-run alone. Step 1 is safe to run at any time.
--   4. Verify (see the end of this file), then optional cleanup (step 9).
--
-- WARNING: after step 5/6 the anon key can no longer read orders, clients,
-- admin_users or the kv table, and the old browser-side login stops working.
-- Run it only after the new edge function and the new client are live.
--
-- Tables that do not exist are skipped (to_regclass guards), columns that do
-- not exist are skipped (information_schema guards).
--
-- UNCERTAIN (verify against your live schema):
--   * orders column names are taken from supabaseDataService.ts
--     (customer_name, customer_email, customer_phone, delivery_address, total,
--      status, payment_status, awb_number, invoice_url). A different name
--      makes the trigger (and so every order insert) fail; adjust the function if
--      your names differ.
--   * admin_users.role may have an old CHECK (admin/editor/viewer) in your
--     database; the edge function writes full-admin/account-manager/production.
--     Step 1 drops any CHECK on admin_users.role and installs the right one.
--   * service_role / postgres bypass RLS in Supabase (BYPASSRLS), so FORCE RLS
--     does not lock the edge function out.
-- =====================================================================

-- ---------------------------------------------------------------------
-- STEP 1: admin_users - auth_user_id, nullable password, role check
-- ---------------------------------------------------------------------
DO $$
DECLARE
  i record;
BEGIN
  IF to_regclass('public.admin_users') IS NULL THEN
    RAISE NOTICE 'admin_users missing, step 1 skipped';
    RETURN;
  END IF;

  ALTER TABLE public.admin_users ADD COLUMN IF NOT EXISTS auth_user_id uuid;
  ALTER TABLE public.admin_users ALTER COLUMN password DROP NOT NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS admin_users_auth_user_id_key
    ON public.admin_users (auth_user_id) WHERE auth_user_id IS NOT NULL;

  -- Replace any legacy role CHECK with the roles the application uses.
  FOR i IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.admin_users'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%role%'
      AND conname <> 'admin_users_role_check_v2'
  LOOP
    EXECUTE format('ALTER TABLE public.admin_users DROP CONSTRAINT %I', i.conname);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admin_users_role_check_v2'
                 AND conrelid = 'public.admin_users'::regclass) THEN
    ALTER TABLE public.admin_users ADD CONSTRAINT admin_users_role_check_v2
      CHECK (role IN ('full-admin', 'account-manager', 'production')) NOT VALID;
  END IF;
END
$$;

-- ---------------------------------------------------------------------
-- STEP 2: admin predicate used by all policies
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bh_is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public
AS $$
  SELECT coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '')
         IN ('full-admin', 'account-manager', 'production')
$$;
REVOKE ALL ON FUNCTION public.bh_is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bh_is_admin() TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- STEP 3: enable + force RLS on every table, drop old policies
--         (tables not listed here are untouched)
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t text;
  p record;
  tables text[] := ARRAY[
    'canvas_sizes', 'frame_types', 'categories', 'subcategories', 'hero_slides',
    'blog_posts', 'clients', 'orders', 'admin_users', 'legal_pages',
    'unsplash_settings', 'unsplash_searches', 'kv_store_bbc0c500',
    'netopia_ipn_queue', 'paintings'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    -- remove every pre-existing policy ("allow all" style) so only ours remain
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', p.policyname, t);
    END LOOP;
  END LOOP;
END
$$;

-- ---------------------------------------------------------------------
-- STEP 4: grants - revoke everything from anon/authenticated, grant back
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t text;
  catalogue text[] := ARRAY['canvas_sizes', 'frame_types', 'categories', 'subcategories',
                            'hero_slides', 'blog_posts', 'legal_pages'];
  operational text[] := ARRAY['canvas_sizes', 'frame_types', 'categories', 'subcategories',
                              'hero_slides', 'blog_posts', 'legal_pages', 'clients', 'orders',
                              'unsplash_settings', 'unsplash_searches', 'paintings'];
  locked text[] := ARRAY['admin_users', 'kv_store_bbc0c500', 'netopia_ipn_queue'];
BEGIN
  FOREACH t IN ARRAY (catalogue || operational || locked) LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
  END LOOP;

  FOREACH t IN ARRAY catalogue LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('GRANT SELECT ON public.%I TO anon', t);
  END LOOP;

  FOREACH t IN ARRAY operational LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
  END LOOP;

  IF to_regclass('public.orders') IS NOT NULL THEN
    GRANT INSERT ON public.orders TO anon;
  END IF;
  IF to_regclass('public.unsplash_searches') IS NOT NULL THEN
    GRANT INSERT ON public.unsplash_searches TO anon;
  END IF;
END
$$;

-- ---------------------------------------------------------------------
-- STEP 5: policies
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t text;
  pub_filter text;
  operational text[] := ARRAY['canvas_sizes', 'frame_types', 'categories', 'subcategories',
                              'hero_slides', 'blog_posts', 'legal_pages', 'clients', 'orders',
                              'unsplash_settings', 'unsplash_searches', 'paintings'];
  has_col boolean;
  order_check text;
BEGIN
  -- 5a. admins: full CRUD on operational tables (authenticated role)
  FOREACH t IN ARRAY operational LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('DROP POLICY IF EXISTS bh_admin_all ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY bh_admin_all ON public.%I FOR ALL TO authenticated '
      'USING (public.bh_is_admin()) WITH CHECK (public.bh_is_admin())', t);
  END LOOP;

  -- 5b. public catalogue read (anon + authenticated)
  FOREACH t IN ARRAY ARRAY['canvas_sizes', 'frame_types', 'categories', 'subcategories', 'legal_pages'] LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('DROP POLICY IF EXISTS bh_public_read ON public.%I', t);
    EXECUTE format('CREATE POLICY bh_public_read ON public.%I FOR SELECT TO anon, authenticated USING (true)', t);
  END LOOP;

  IF to_regclass('public.hero_slides') IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'hero_slides' AND column_name = 'is_active')
      INTO has_col;
    pub_filter := CASE WHEN has_col THEN 'coalesce(is_active, false)' ELSE 'true' END;
    DROP POLICY IF EXISTS bh_public_read ON public.hero_slides;
    EXECUTE format('CREATE POLICY bh_public_read ON public.hero_slides FOR SELECT TO anon, authenticated USING (%s)', pub_filter);
  END IF;

  IF to_regclass('public.blog_posts') IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'blog_posts' AND column_name = 'is_published')
      INTO has_col;
    pub_filter := CASE WHEN has_col THEN 'coalesce(is_published, false)' ELSE 'true' END;
    DROP POLICY IF EXISTS bh_public_read ON public.blog_posts;
    EXECUTE format('CREATE POLICY bh_public_read ON public.blog_posts FOR SELECT TO anon, authenticated USING (%s)', pub_filter);
  END IF;

  -- 5c. anonymous checkout: INSERT only, initial values only
  IF to_regclass('public.orders') IS NOT NULL THEN
    order_check := $c$ status = 'new' AND payment_status IN ('unpaid', 'cod', 'pending')
      AND coalesce(total, 0) >= 0 $c$;
    FOR t IN SELECT unnest(ARRAY['awb_number', 'awb_status', 'awb_tracking_url', 'awb_generated_at', 'invoice_url'])
    LOOP
      SELECT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = t)
        INTO has_col;
      IF has_col THEN order_check := order_check || format(' AND %I IS NULL', t); END IF;
    END LOOP;
    DROP POLICY IF EXISTS bh_anon_insert ON public.orders;
    EXECUTE format('CREATE POLICY bh_anon_insert ON public.orders FOR INSERT TO anon WITH CHECK (%s)', order_check);
  END IF;

  -- 5d. search analytics: anonymous INSERT only
  IF to_regclass('public.unsplash_searches') IS NOT NULL THEN
    DROP POLICY IF EXISTS bh_anon_insert ON public.unsplash_searches;
    CREATE POLICY bh_anon_insert ON public.unsplash_searches FOR INSERT TO anon
      WITH CHECK (char_length(query) BETWEEN 1 AND 200);
  END IF;

  -- admin_users, kv_store_bbc0c500, netopia_ipn_queue: no policies = service role only.
END
$$;

-- ---------------------------------------------------------------------
-- STEP 6: SECURITY DEFINER trigger - maintain clients from orders
--         (mirrors AdminContext.addOrder: upsert by lower(email), update
--          name/phone/address, total_orders + 1, total_spent + total)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bh_sync_client_from_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_email text := lower(btrim(NEW.customer_email));
  v_id uuid;
BEGIN
  IF v_email IS NULL OR v_email = '' THEN
    RETURN NEW;
  END IF;

  -- serialise concurrent orders of the same customer
  PERFORM pg_advisory_xact_lock(hashtextextended('bh_client:' || v_email, 0));

  SELECT id INTO v_id FROM public.clients WHERE lower(email) = v_email ORDER BY created_at LIMIT 1;

  IF v_id IS NULL THEN
    INSERT INTO public.clients (name, email, phone, address, total_orders, total_spent)
    VALUES (coalesce(NEW.customer_name, ''), v_email, coalesce(NEW.customer_phone, ''),
            NEW.delivery_address, 1, coalesce(NEW.total, 0));
  ELSE
    UPDATE public.clients
       SET name = coalesce(nullif(NEW.customer_name, ''), name),
           phone = coalesce(nullif(NEW.customer_phone, ''), phone),
           address = coalesce(nullif(NEW.delivery_address, ''), address),
           total_orders = coalesce(total_orders, 0) + 1,
           total_spent = coalesce(total_spent, 0) + coalesce(NEW.total, 0)
     WHERE id = v_id;
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.bh_sync_client_from_order() FROM PUBLIC;

DO $$
BEGIN
  IF to_regclass('public.orders') IS NULL OR to_regclass('public.clients') IS NULL THEN
    RAISE NOTICE 'orders/clients missing, trigger skipped';
    RETURN;
  END IF;
  DROP TRIGGER IF EXISTS bh_orders_sync_client ON public.orders;
  CREATE TRIGGER bh_orders_sync_client
    AFTER INSERT ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public.bh_sync_client_from_order();
END
$$;

-- Note: AdminContext.addOrder (admin UI) also updates clients itself. After the
-- trigger exists, that client-side upsert must be removed or totals double.

-- ---------------------------------------------------------------------
-- STEP 7: verification queries (read-only, run after the script)
-- ---------------------------------------------------------------------
--   SELECT tablename, rowsecurity, forcerowsecurity FROM pg_tables t
--     JOIN pg_class c ON c.relname = t.tablename WHERE schemaname = 'public';
--   SELECT tablename, policyname, roles, cmd FROM pg_policies WHERE schemaname = 'public' ORDER BY 1, 2;
--   -- With the anon key (REST): GET /rest/v1/admin_users must return 401/permission denied,
--   -- GET /rest/v1/orders must return permission denied, POST /rest/v1/orders with
--   -- Prefer: return=minimal must return 201.

-- ---------------------------------------------------------------------
-- STEP 8: leftovers (manual, after every admin has logged in once)
--   SELECT username FROM public.admin_users WHERE auth_user_id IS NULL;   -- never logged in
--   SELECT username FROM public.admin_users WHERE password IS NOT NULL AND password NOT LIKE 'pbkdf2-sha256$%';
--   -- Optional validation of the role constraint once data is clean:
--   -- ALTER TABLE public.admin_users VALIDATE CONSTRAINT admin_users_role_check_v2;
-- STEP 9: optional cleanup after verification
--   -- UPDATE public.admin_users SET password = NULL WHERE auth_user_id IS NOT NULL
--   --   AND password NOT LIKE 'pbkdf2-sha256$%';  -- should affect 0 rows
-- ---------------------------------------------------------------------

-- =====================================================================
-- ROLLBACK (commented; run manually if needed). Reopens the database to the
-- anon key, so do it only to restore service in an emergency, then rotate.
-- =====================================================================
-- DROP TRIGGER IF EXISTS bh_orders_sync_client ON public.orders;
-- DROP FUNCTION IF EXISTS public.bh_sync_client_from_order();
-- DO $$ DECLARE t text; p record; BEGIN
--   FOREACH t IN ARRAY ARRAY['canvas_sizes','frame_types','categories','subcategories','hero_slides',
--     'blog_posts','clients','orders','admin_users','legal_pages','unsplash_settings','unsplash_searches',
--     'kv_store_bbc0c500','netopia_ipn_queue','paintings'] LOOP
--     IF to_regclass(format('public.%I', t)) IS NULL THEN CONTINUE; END IF;
--     FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t LOOP
--       EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
--     END LOOP;
--     EXECUTE format('ALTER TABLE public.%I NO FORCE ROW LEVEL SECURITY', t);
--     EXECUTE format('ALTER TABLE public.%I DISABLE ROW LEVEL SECURITY', t);
--     EXECUTE format('GRANT ALL ON public.%I TO anon, authenticated', t);
--   END LOOP; END $$;
-- DROP FUNCTION IF EXISTS public.bh_is_admin();
-- -- admin_users.auth_user_id and the nullable password are harmless; keep them.
-- -- Also restore the previous edge function version.
