# Base de datos (Supabase)

Proyecto de producción: `guiodzpmmdofzqawfpte`.

## Estado de las migraciones

Hasta el 2026-11-29 la base de producción se modificó desde el SQL Editor, así que su
historial de migraciones está **vacío**. Desde entonces el repo refleja el esquema real:

| Migración | Qué hace | En producción |
| --- | --- | --- |
| `20260626…` a `20260627130000` | Esquema original (tablas, seeds de ejemplo) | Equivalente ya aplicado a mano |
| `20260627125900_categories_name_no_unico` | Quita el `UNIQUE(name)` global que rompía la migración siguiente en una base nueva | Ya está así |
| `20261129130000_linea_base_produccion` | `user_id` + FK en cascada, RLS por dueño, triggers `set_user_id` y `handle_new_user` (relevado de producción) | Ya está así (no debería cambiar nada) |
| `20261129130100_endurecimiento` | Quita permisos a `anon`, bloquea las funciones de trigger por RPC, `search_path`, `DEFAULT auth.uid()`, políticas con `(select auth.uid())` e índices | **Pendiente** |

Las migraciones se probaron sobre un Postgres 16 vacío con stubs de `auth` (aplican en orden,
son re-ejecutables, y con dos usuarios B no ve, edita ni borra datos de A).

## Antes del primer `supabase db push` contra producción

Como el historial está vacío, `db push` intentaría aplicar todo desde cero y fallaría.
Primero hay que marcar como aplicadas las migraciones que ya están:

```sh
supabase link --project-ref guiodzpmmdofzqawfpte
supabase migration repair --status applied \
  20260626002006 20260626120000 20260627120000 20260627125900 20260627130000 20261129130000
supabase db push --dry-run   # debería listar solo 20261129130100_endurecimiento
```

Alternativa sin CLI: pegar `20261129130100_endurecimiento.sql` en el SQL Editor.

## Después de aplicar el endurecimiento

- Correr el advisor de seguridad: no deberían quedar avisos de `handle_new_user` ni de `set_user_id`.
- Probar el aislamiento contra un proyecto de prueba: `npm run check:rls` (ver el script).
- En Auth > Settings, activar "Leaked password protection" (es configuración, no migración).

## Tipos

`src/integrations/supabase/types.ts` se generó desde producción el 2026-11-29. Para regenerarlo:
`supabase gen types typescript --project-id guiodzpmmdofzqawfpte > src/integrations/supabase/types.ts`
(y volver a dejar `user_id` opcional en `Insert`).

## Backups

El plan Free de Supabase no garantiza restauración, así que hay un backup propio:
`.github/workflows/backup-semanal.yml` corre los lunes a las 03:00 (hora de Argentina) y se
puede correr a mano desde Actions > Backup semanal > Run workflow. Hace un `pg_dump` de los
esquemas `public`, `auth` y `supabase_migrations`, lo cifra con AES256 y lo guarda como artifact
durante 90 días. El repo es público: sin `BACKUP_PASSPHRASE` el archivo no se puede abrir.

### Configuración (una sola vez)

En GitHub, Settings > Secrets and variables > Actions > New repository secret:

- `SUPABASE_DB_URL`: en Supabase, Connect > Session pooler (puerto 5432). Tiene la forma
  `postgresql://postgres.guiodzpmmdofzqawfpte:<contraseña>@aws-0-<región>.pooler.supabase.com:5432/postgres`.
  La conexión directa no sirve: en Free es solo IPv6 y GitHub Actions no tiene IPv6.
- `BACKUP_PASSPHRASE`: una contraseña larga. Guardala en tu gestor de contraseñas: sin ella no
  hay forma de abrir los backups.

### Restaurar

```sh
gpg --decrypt finanzas-AAAA-MM-DD.dump.gpg > finanzas.dump
pg_restore --list finanzas.dump | head          # ver qué contiene

# En un proyecto nuevo de Supabase (ya trae el esquema auth):
pg_restore --no-owner --no-privileges --data-only --schema=auth -d "$NUEVA_DB_URL" finanzas.dump
pg_restore --no-owner --no-privileges --schema=public --schema=supabase_migrations -d "$NUEVA_DB_URL" finanzas.dump
```

Después de restaurar, volver a aplicar los permisos con `20261129130100_endurecimiento.sql`
(el dump no incluye privilegios) y probar con `npm run check:rls` si es un proyecto de prueba.
