-- =====================================================================
-- VetConnect - Migración HU-10 (Recuperación de contraseña)
-- Archivo: database/migracion_hu10.sql
--
-- Qué hace: crea la tabla donde se guardan los enlaces de recuperación.
-- Importante: NO se guarda el token real, solo su huella (hash SHA-256).
-- Así, aunque alguien viera la base de datos, no podría usar los enlaces.
--
-- Cómo correrla (una sola vez), desde pgAdmin o desde la terminal:
--   psql -U postgres -d NOMBRE_DE_TU_BASE -f database/migracion_hu10.sql
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.recuperaciones_password (
    id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id  integer NOT NULL
                REFERENCES public.usuarios(id) ON DELETE CASCADE,
    token_hash  character(64) NOT NULL UNIQUE,      -- huella SHA-256 del token
    expira_en   timestamp without time zone NOT NULL,
    usado_en    timestamp without time zone,        -- NULL = todavía sin usar
    creado_en   timestamp without time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_recuperaciones_usuario
    ON public.recuperaciones_password (usuario_id, creado_en DESC);
