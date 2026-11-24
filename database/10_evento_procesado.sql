-- =====================================================================
-- 10. Idempotencia persistente de los consumidores de RabbitMQ
-- =====================================================================
-- Guarda qué evento del outbox ya procesó cada consumidor (auditoria, notificaciones), de modo que una
-- reentrega de RabbitMQ (entrega "al menos una vez") no repita el efecto.
--
-- CREA UNA TABLA: el conteo de tablas del esquema booking que verifica el backend al arrancar pasa a 31
-- (db.service.ts ya lo acepta). Se puede ejecutar varias veces sin problema. Ejecutar en la BD local y en Supabase.
-- Ejecutar DESPUÉS de 03_integracion.sql.
SET search_path = booking, public;

BEGIN;

CREATE TABLE IF NOT EXISTS evento_procesado (
  consumidor   varchar(40)  NOT NULL,
  evento_id    bigint       NOT NULL,
  procesado_en timestamptz  NOT NULL DEFAULT now(),
  PRIMARY KEY (consumidor, evento_id)   -- sin FK a evento_outbox a propósito (limpiar_pruebas.sql vacía el outbox)
);

COMMENT ON TABLE evento_procesado IS 'Eventos ya procesados por cada consumidor del bus (idempotencia).';

-- El rol restringido del backend (endurecer_rol_backend.sql) necesita acceso si ya existe
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_backend') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON booking.evento_procesado TO app_backend;
  END IF;
END $$;

COMMIT;
