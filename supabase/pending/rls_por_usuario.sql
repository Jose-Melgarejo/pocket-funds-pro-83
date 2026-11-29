-- BORRADOR: NO APLICAR hasta compararlo con `supabase db pull` del proyecto real.
-- Ver supabase/pending/README.md.
-- Es idempotente a propósito: si producción ya está así, no debería cambiar nada.

-- 1. Columna de dueño con borrado en cascada.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['entities','accounts','categories','movements'] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS user_id uuid DEFAULT auth.uid()', t);
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = format('public.%I', t)::regclass
        AND contype = 'f'
        AND confrelid = 'auth.users'::regclass
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
        t, t || '_user_id_fkey');
    END IF;
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(user_id)', t || '_user_id_idx', t);
  END LOOP;
END $$;

-- Las filas sembradas por las migraciones viejas quedan sin dueño (invisibles con RLS).
-- Revisar y asignar o borrar antes de exigir NOT NULL:
--   SELECT 'entities', count(*) FROM public.entities WHERE user_id IS NULL UNION ALL ...
-- ALTER TABLE public.<tabla> ALTER COLUMN user_id SET NOT NULL;

-- 2. Categorías: el nombre es único por usuario y entidad, no global.
ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_name_key;

-- 3. Sin acceso anónimo y RLS forzado.
REVOKE ALL ON public.entities, public.accounts, public.categories, public.movements FROM anon;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['entities','accounts','categories','movements'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);

    -- Políticas abiertas de las migraciones originales.
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Public read ' || t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Public write ' || t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Public update ' || t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Public delete ' || t, t);

    -- Políticas por dueño.
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_owner_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((select auth.uid()) = user_id)', t || '_owner_select', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_owner_insert', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id)', t || '_owner_insert', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_owner_update', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id)', t || '_owner_update', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_owner_delete', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((select auth.uid()) = user_id)', t || '_owner_delete', t);
  END LOOP;
END $$;

-- 4. Pendiente (sale del db pull): impedir que un movimiento apunte a entidades,
--    cuentas o categorías de otro usuario (hoy las FK no lo validan).
