-- Endurecimiento sobre la línea base. Resuelve los avisos del advisor de seguridad
-- y de rendimiento del 2026-11-29. No cambia qué datos ve cada usuario.
-- NO se aplicó en producción: revisar y aplicar a mano (ver supabase/README.md).

-- 1. El rol anon no necesita ningún permiso sobre estas tablas (RLS ya lo bloquea,
--    pero TRUNCATE no pasa por RLS).
REVOKE ALL ON public.entities, public.accounts, public.categories, public.movements FROM anon;
REVOKE TRUNCATE, TRIGGER, REFERENCES
  ON public.entities, public.accounts, public.categories, public.movements FROM authenticated;

-- 2. Funciones de trigger: nadie tiene que poder llamarlas por la API (/rest/v1/rpc).
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.set_user_id() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.set_user_id() SET search_path = public;

-- 3. user_id por defecto = usuario de la sesión (además del trigger).
ALTER TABLE public.entities   ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER TABLE public.accounts   ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER TABLE public.categories ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER TABLE public.movements  ALTER COLUMN user_id SET DEFAULT auth.uid();

-- 4. Políticas: solo para usuarios con sesión y con auth.uid() evaluado una vez por consulta.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['entities','accounts','categories','movements'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_user', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()))',
      t || '_user', t);
  END LOOP;
END $$;

-- 5. Índices para RLS y para las FK sin índice.
CREATE INDEX IF NOT EXISTS entities_user_id_idx      ON public.entities(user_id);
CREATE INDEX IF NOT EXISTS accounts_user_id_idx      ON public.accounts(user_id);
CREATE INDEX IF NOT EXISTS accounts_entity_id_idx    ON public.accounts(entity_id);
CREATE INDEX IF NOT EXISTS categories_user_id_idx    ON public.categories(user_id);
CREATE INDEX IF NOT EXISTS categories_entity_id_idx  ON public.categories(entity_id);
CREATE INDEX IF NOT EXISTS movements_user_date_idx   ON public.movements(user_id, date DESC);
CREATE INDEX IF NOT EXISTS movements_to_entity_idx   ON public.movements(to_entity_id);
CREATE INDEX IF NOT EXISTS movements_to_account_idx  ON public.movements(to_account_id);
