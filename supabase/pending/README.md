# Cambios de esquema pendientes de reconciliar

**No aplicar todavía.** Esta carpeta no la lee `supabase db push` a propósito.

Las migraciones de `supabase/migrations/` no reflejan la base de producción: producción ya tiene
`user_id` en `entities`, `accounts`, `categories` y `movements`, y no deja leer nada al rol `anon`.
Esos cambios se hicieron fuera del repo, así que una base nueva creada desde estas migraciones
quedaría **abierta** (políticas `USING (true)` para `anon`).

## Pasos para cerrarlo

1. Con acceso al proyecto real, exportar el esquema:
   `supabase link --project-ref <ref> && supabase db pull`
   Eso genera una migración nueva con las tablas, políticas, triggers y FKs tal como están.
2. Comparar el resultado con `rls_por_usuario.sql`. Si la migración exportada ya cubre todo,
   borrar el borrador. Si falta algo (por ejemplo `ON DELETE CASCADE` hacia `auth.users`),
   moverlo a una migración nueva.
3. Regenerar tipos: `supabase gen types typescript --project-id <ref> > src/integrations/supabase/types.ts`.
4. Correr la prueba de aislamiento contra un proyecto de **prueba** (ver `scripts/check-rls-isolation.mjs`).

## Qué valida `rls_por_usuario.sql`

- Cada tabla tiene `user_id uuid not null default auth.uid()` con FK a `auth.users` y `on delete cascade`
  (para que "Eliminar cuenta" borre los datos).
- RLS activo y forzado; sin permisos para `anon`; políticas por dueño (`auth.uid() = user_id`).
- Se elimina el `UNIQUE(name)` global de `categories`, que impide que dos usuarios tengan la misma categoría.
- No incluye el trigger de datos iniciales de usuarios nuevos: existe en producción pero no se conoce
  su definición. Tiene que salir del `db pull`.
