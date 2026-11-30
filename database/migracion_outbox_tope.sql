-- =====================================================================
-- Migración: tope de intentos de publicación del outbox (hallazgo 5)
-- =====================================================================
-- Añade a evento_outbox el conteo de intentos fallidos, el último error y la marca de cuarentena (fallido_en).
-- El job publicar-outbox ya no toma los eventos con fallido_en; se reactivan con POST /api/v1/admin/events/outbox/retry.
--
-- No crea tablas. Idempotente: se puede ejecutar varias veces. Ejecutar en la BD local y en Supabase,
-- DESPUÉS de 03_integracion.sql y ANTES de desplegar el backend de esta rama (el backend consulta las columnas nuevas).
SET search_path = booking, public;

BEGIN;

ALTER TABLE evento_outbox ADD COLUMN IF NOT EXISTS intentos_publicacion int NOT NULL DEFAULT 0;
ALTER TABLE evento_outbox ADD COLUMN IF NOT EXISTS ultimo_error         text;
ALTER TABLE evento_outbox ADD COLUMN IF NOT EXISTS fallido_en           timestamptz;  -- NULL = no está en cuarentena

CREATE INDEX IF NOT EXISTS ix_outbox_fallido ON evento_outbox (id) WHERE fallido_en IS NOT NULL;

COMMENT ON COLUMN evento_outbox.intentos_publicacion IS 'Intentos de publicación que fallaron por culpa del evento (no cuenta caídas del broker).';
COMMENT ON COLUMN evento_outbox.fallido_en           IS 'Cuarentena: al llegar a OUTBOX_MAX_INTENTOS el job deja de tomarlo hasta que un ADMIN lo reactive.';

COMMIT;
