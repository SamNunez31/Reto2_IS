-- =====================================================================
-- Migración: id de la petición en cada evento del outbox (Reto 3, correlación de extremo a extremo)
-- =====================================================================
-- evento_outbox.correlacion_id agrupa el flujo de una reserva (es el id de la reserva) y no cambia. Esta migración añade
-- traza_id: el X-Correlation-Id de la petición HTTP que originó el evento. El backend lo deja en la transacción
-- (set_config('app.traza_id', ..., true)) y un trigger BEFORE INSERT lo copia a la fila, venga el evento de una función
-- SQL, de un trigger o de un INSERT directo. Sin petición (jobs) queda NULL.
--
-- Aditivo y idempotente; no crea tablas. Ejecutar en la BD local y en Supabase, DESPUÉS de 03_integracion.sql y ANTES de
-- desplegar el backend de esta rama (el job de outbox consulta la columna).
SET search_path = booking, public;

BEGIN;

ALTER TABLE evento_outbox ADD COLUMN IF NOT EXISTS traza_id varchar(64);

CREATE INDEX IF NOT EXISTS ix_outbox_traza ON evento_outbox (traza_id) WHERE traza_id IS NOT NULL;

CREATE OR REPLACE FUNCTION tg_outbox_traza() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.traza_id IS NULL THEN
    NEW.traza_id := NULLIF(left(current_setting('app.traza_id', true), 64), '');
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_outbox_traza ON evento_outbox;
CREATE TRIGGER trg_outbox_traza BEFORE INSERT ON evento_outbox FOR EACH ROW EXECUTE FUNCTION tg_outbox_traza();

COMMENT ON COLUMN evento_outbox.traza_id IS 'X-Correlation-Id de la petición HTTP que originó el evento (NULL si lo generó un job).';

COMMIT;
