-- =====================================================================
-- VetConnect - Migración: invitaciones de registro para veterinarios
-- Archivo: database/migracion_invitaciones.sql
--
-- Qué hace:
--   1. Crea la tabla donde se guardan las invitaciones que envía un
--      administrador. NO se guarda el token real, solo su huella
--      (SHA-256), igual que en recuperaciones_password.
--   2. Enlaza cada ficha de veterinario con su cuenta de acceso
--      (veterinarios.usuario_id).
--
-- Cómo correrla (una sola vez):
--   psql -U postgres -d NOMBRE_DE_TU_BASE -f database/migracion_invitaciones.sql
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.invitaciones (
    id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    correo          character varying(150) NOT NULL,
    veterinario_id  integer NOT NULL
                    REFERENCES public.veterinarios(id) ON DELETE CASCADE,
    token_hash      character(64) NOT NULL UNIQUE,
    expira_en       timestamp without time zone NOT NULL,
    usado_en        timestamp without time zone,   -- NULL = todavía sin usar
    revocada_en     timestamp without time zone,   -- NULL = no revocada
    creado_por      integer NOT NULL REFERENCES public.usuarios(id),
    creado_en       timestamp without time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invitaciones_veterinario
    ON public.invitaciones (veterinario_id, creado_en DESC);

-- Cuenta de acceso de cada veterinario (NULL = aún no se ha registrado)
ALTER TABLE public.veterinarios
    ADD COLUMN IF NOT EXISTS usuario_id integer UNIQUE
    REFERENCES public.usuarios(id) ON DELETE SET NULL;

-- Cuentas que ya existían: si el correo de una ficha coincide con el de
-- un usuario veterinario, se enlazan automáticamente.
UPDATE public.veterinarios v
   SET usuario_id = u.id
  FROM public.usuarios u
 WHERE v.usuario_id IS NULL
   AND u.rol = 'veterinario'
   AND lower(v.correo) = u.correo
   AND NOT EXISTS (SELECT 1 FROM public.veterinarios o WHERE o.usuario_id = u.id);
