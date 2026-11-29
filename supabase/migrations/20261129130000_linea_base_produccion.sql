-- Línea base: lleva una base creada con las migraciones anteriores al estado REAL
-- de producción (proyecto guiodzpmmdofzqawfpte), relevado con consultas de solo lectura
-- el 2026-11-29. En producción no debería cambiar nada: todo es idempotente.
--
-- IMPORTANTE: el historial de migraciones de producción está vacío (todo se aplicó desde
-- el SQL Editor). Antes de cualquier `supabase db push` contra producción, marcar como
-- aplicadas las migraciones existentes. Ver supabase/README.md.

-- ─── 1. Dueño de cada fila ────────────────────────────────────────────────────

-- Las migraciones originales siembran filas sin dueño (entidades, cuentas y categorías
-- de ejemplo). En producción no existen (user_id es NOT NULL); en una base nueva se
-- eliminan para poder exigir NOT NULL.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['movements','categories','accounts','entities'] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS user_id uuid', t);
    EXECUTE format('DELETE FROM public.%I WHERE user_id IS NULL', t);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN user_id SET NOT NULL', t);
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = format('public.%I', t)::regclass AND conname = t || '_user_id_fkey'
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
        t, t || '_user_id_fkey');
    END IF;
  END LOOP;
END $$;

-- Completa user_id con el usuario de la sesión si el cliente no lo manda.
CREATE OR REPLACE FUNCTION public.set_user_id()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
    BEGIN
      IF NEW.user_id IS NULL THEN
        NEW.user_id = auth.uid();
      END IF;
      RETURN NEW;
    END;
    $function$;

DROP TRIGGER IF EXISTS set_user_id_entities ON public.entities;
CREATE TRIGGER set_user_id_entities BEFORE INSERT ON public.entities
  FOR EACH ROW EXECUTE FUNCTION public.set_user_id();
DROP TRIGGER IF EXISTS set_user_id_accounts ON public.accounts;
CREATE TRIGGER set_user_id_accounts BEFORE INSERT ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_user_id();
DROP TRIGGER IF EXISTS set_user_id_categories ON public.categories;
CREATE TRIGGER set_user_id_categories BEFORE INSERT ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.set_user_id();
DROP TRIGGER IF EXISTS set_user_id_movements ON public.movements;
CREATE TRIGGER set_user_id_movements BEFORE INSERT ON public.movements
  FOR EACH ROW EXECUTE FUNCTION public.set_user_id();

-- ─── 2. Categorías: únicas por entidad, no globales ───────────────────────────

ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_name_key;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'categories_name_entity_unique'
  ) THEN
    ALTER TABLE public.categories
      ADD CONSTRAINT categories_name_entity_unique UNIQUE (name, entity_id);
  END IF;
END $$;

-- ─── 3. RLS por dueño ─────────────────────────────────────────────────────────

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['entities','accounts','categories','movements'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    -- Políticas abiertas de las migraciones originales.
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Public read ' || t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Public write ' || t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Public update ' || t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Public delete ' || t, t);
    -- Política de producción (la ajusta la migración de endurecimiento).
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_user', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())',
      t || '_user', t);
  END LOOP;
END $$;

-- ─── 4. Datos iniciales de cada usuario nuevo ─────────────────────────────────

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    DECLARE
      personal_id UUID;
    BEGIN
      INSERT INTO public.entities (name, type, color, active, sort_order, user_id)
      VALUES ('Personal', 'personal', '#3b82f6', true, 0, NEW.id)
      RETURNING id INTO personal_id;

      INSERT INTO public.accounts (name, type, entity_id, active, user_id) VALUES
        ('Efectivo', 'personal', personal_id, true, NEW.id),
        ('Banco', 'personal', personal_id, true, NEW.id),
        ('Mercado Pago', 'personal', personal_id, true, NEW.id),
        ('Tarjeta', 'personal', personal_id, true, NEW.id);

      INSERT INTO public.categories (name, suggested_type, entity_id, active, user_id) VALUES
        ('Alimentación', 'expense', personal_id, true, NEW.id),
        ('Vivienda y hogar', 'expense', personal_id, true, NEW.id),
        ('Servicios y suscripciones', 'expense', personal_id, true, NEW.id),
        ('Transporte', 'expense', personal_id, true, NEW.id),
        ('Auto', 'expense', personal_id, true, NEW.id),
        ('Salud', 'expense', personal_id, true, NEW.id),
        ('Educación y formación', 'expense', personal_id, true, NEW.id),
        ('Hijos y familia', 'expense', personal_id, true, NEW.id),
        ('Indumentaria', 'expense', personal_id, true, NEW.id),
        ('Casa y equipamiento', 'expense', personal_id, true, NEW.id),
        ('Tarjetas y deudas', 'expense', personal_id, true, NEW.id),
        ('Otros gastos', 'expense', personal_id, true, NEW.id),
        ('Sueldo / Ingreso', 'income', personal_id, true, NEW.id),
        ('Ingreso extra', 'income', personal_id, true, NEW.id);

      RETURN NEW;
    END;
    $function$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
