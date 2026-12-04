-- =====================================================================
-- VetConnect - Migración: descuento del inventario en las historias clínicas
-- Archivo: database/migracion_descuento_inventario.sql
--
-- Qué hace: a cada medicamento recetado en una historia clínica le agrega
-- dos datos nuevos, para saber de dónde salió y cuánto se descontó:
--   medicamento_id       -> el medicamento del inventario que se usó
--   cantidad_descontada  -> las unidades que se descontaron
--
-- Es segura: las dos columnas pueden quedar vacías, así que las historias
-- que ya existen (que se hicieron antes del inventario) no se tocan.
--
-- Cómo correrla (una sola vez), desde pgAdmin o desde la terminal:
--   psql -U postgres -d NOMBRE_DE_TU_BASE -f database/migracion_descuento_inventario.sql
-- =====================================================================

ALTER TABLE public.medicamentos_recetados
    ADD COLUMN IF NOT EXISTS medicamento_id integer
        REFERENCES public.medicamentos(id),
    ADD COLUMN IF NOT EXISTS cantidad_descontada integer
        CHECK (cantidad_descontada > 0);
