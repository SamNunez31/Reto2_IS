-- =====================================================================
-- Migración: moneda explícita en los eventos del outbox (Reto 3, interoperabilidad semántica)
-- =====================================================================
-- Los eventos con importes (PagoRegistrado.monto, ReembolsoRegistrado.monto, ReservaModificada.totalAnterior/totalNuevo)
-- viajaban sin moneda. Un trigger BEFORE INSERT añade "currency": "USD" al payload cuando trae alguno de esos campos y
-- todavía no declara moneda. Así cubre también los eventos que se creen en el futuro, sin reemplazar las funciones
-- que los emiten. Es ADITIVO: no se quita ni cambia ningún campo.
--
-- No toca los eventos ya guardados (son historia; ya se entregaron sin moneda). No crea tablas. Idempotente.
-- Ejecutar en la BD local y en Supabase, DESPUÉS de 03_integracion.sql. No requiere reiniciar el backend.
SET search_path = booking, public;

BEGIN;

CREATE OR REPLACE FUNCTION tg_outbox_moneda() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.payload ?| ARRAY['monto', 'totalAnterior', 'totalNuevo', 'total'] AND NOT (NEW.payload ? 'currency') THEN
    NEW.payload := NEW.payload || jsonb_build_object('currency', 'USD');   -- todo el nodo opera en USD
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_outbox_moneda ON evento_outbox;
CREATE TRIGGER trg_outbox_moneda BEFORE INSERT ON evento_outbox FOR EACH ROW EXECUTE FUNCTION tg_outbox_moneda();

COMMENT ON FUNCTION tg_outbox_moneda() IS 'Añade currency=USD al payload de los eventos del outbox que llevan importes.';

COMMIT;
