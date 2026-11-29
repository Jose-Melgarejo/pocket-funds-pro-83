-- Gasto personal pagado con la billetera de un negocio.
-- Una sola carga guarda dos movimientos atados por group_id:
--   1. el retiro del negocio a Personal (kind = retiro_negocio, no es gasto del negocio)
--   2. el gasto personal (kind = gasto_personal, con su categoría)
-- Los movimientos que ya existen no cambian (group_id queda vacío).
-- NO se aplica sola: aplicar a mano con OK del usuario (ver supabase/README.md).

ALTER TABLE public.movements ADD COLUMN IF NOT EXISTS group_id uuid;
CREATE INDEX IF NOT EXISTS movements_group_id_idx
  ON public.movements(group_id) WHERE group_id IS NOT NULL;

-- Crea o actualiza un gasto personal y su retiro automático, todo junto.
-- p_id NULL = gasto nuevo. Si la billetera es de un negocio, crea/actualiza el retiro;
-- si es de Personal (o no hay billetera), borra el retiro del grupo y desata el gasto.
-- SECURITY INVOKER: corre con los permisos del usuario, así que RLS sigue aplicando.
CREATE OR REPLACE FUNCTION public.guardar_gasto_personal(
  p_id                 uuid,
  p_personal_entity_id uuid,
  p_date               date,
  p_amount             numeric,
  p_category_id        uuid,
  p_account_id         uuid,
  p_description        text,
  p_notes              text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_business_id   uuid;
  v_group_id      uuid;
  v_gasto_id      uuid := p_id;
  v_retiro_desc   text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sin sesión';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'El monto debe ser mayor a 0';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM entities WHERE id = p_personal_entity_id AND type = 'personal') THEN
    RAISE EXCEPTION 'La entidad del gasto tiene que ser personal';
  END IF;

  -- ¿La billetera es de un negocio?
  SELECT e.id INTO v_business_id
  FROM accounts a JOIN entities e ON e.id = a.entity_id
  WHERE a.id = p_account_id AND e.type = 'business';

  IF v_gasto_id IS NULL THEN
    IF v_business_id IS NULL THEN
      RAISE EXCEPTION 'Esta función es para gastos pagados con una billetera de negocio';
    END IF;
    v_group_id := gen_random_uuid();
    INSERT INTO movements (date, description, type, kind, category_id, account_id,
                           entity_id, to_entity_id, amount, notes, group_id)
    VALUES (p_date, p_description, 'expense', 'gasto_personal', p_category_id, p_account_id,
            p_personal_entity_id, NULL, p_amount, p_notes, v_group_id)
    RETURNING id INTO v_gasto_id;
  ELSE
    SELECT group_id INTO v_group_id FROM movements
    WHERE id = v_gasto_id AND kind = 'gasto_personal';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No se encontró el gasto';
    END IF;
    IF v_business_id IS NOT NULL AND v_group_id IS NULL THEN
      v_group_id := gen_random_uuid();
    END IF;
    UPDATE movements SET
      date = p_date, description = p_description, category_id = p_category_id,
      account_id = p_account_id, entity_id = p_personal_entity_id, amount = p_amount,
      notes = p_notes, group_id = CASE WHEN v_business_id IS NULL THEN NULL ELSE v_group_id END
    WHERE id = v_gasto_id;
  END IF;

  IF v_business_id IS NULL THEN
    -- Ya no se pagó con un negocio: el retiro automático sobra
    IF v_group_id IS NOT NULL THEN
      DELETE FROM movements WHERE group_id = v_group_id AND kind = 'retiro_negocio';
    END IF;
    RETURN v_gasto_id;
  END IF;

  v_retiro_desc := 'Retiro para: ' || COALESCE(
    NULLIF(btrim(p_description), ''),
    (SELECT name FROM categories WHERE id = p_category_id),
    'gasto personal');

  UPDATE movements SET
    date = p_date, amount = p_amount, account_id = p_account_id,
    entity_id = v_business_id, to_entity_id = p_personal_entity_id, description = v_retiro_desc
  WHERE group_id = v_group_id AND kind = 'retiro_negocio';
  IF NOT FOUND THEN
    INSERT INTO movements (date, description, type, kind, category_id, account_id,
                           entity_id, to_entity_id, amount, group_id)
    VALUES (p_date, v_retiro_desc, 'expense', 'retiro_negocio', NULL, p_account_id,
            v_business_id, p_personal_entity_id, p_amount, v_group_id);
  END IF;

  RETURN v_gasto_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.guardar_gasto_personal(uuid, uuid, date, numeric, uuid, uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guardar_gasto_personal(uuid, uuid, date, numeric, uuid, uuid, text, text)
  TO authenticated;
