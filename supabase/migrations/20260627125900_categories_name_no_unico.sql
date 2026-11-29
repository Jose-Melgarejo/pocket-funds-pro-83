-- Agregada el 2026-11-29 (con fecha anterior a propósito): la migración siguiente
-- siembra categorías con el mismo nombre en varias entidades, lo que choca con el
-- UNIQUE(name) global de la primera migración y hacía fallar una base nueva.
-- En producción este constraint ya no existe.
ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_name_key;
