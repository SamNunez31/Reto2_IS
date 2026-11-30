-- =====================================================================
-- Migración: pipeline de reporte de ocupación e ingresos (Reto 3, semana 14)
-- =====================================================================
-- Destino del pipeline `backend/src/pipelines/reporte`: una fila por alojamiento (instantánea de la última corrida) y una
-- dead-letter con los registros que no pasaron las reglas de calidad (nunca se corrigen en silencio).
--
-- Aditiva e idempotente (CREATE ... IF NOT EXISTS, transacción). Añade 2 tablas: el arranque del backend acepta 31 o 33.
-- Ejecutar en la BD local y en Supabase ANTES de desplegar el backend de esta rama si se quiere usar el pipeline.
SET search_path = booking, public;

BEGIN;

CREATE TABLE IF NOT EXISTS pipeline_ocupacion (
  alojamiento_codigo  integer       PRIMARY KEY,        -- clave natural: upsert idempotente
  nombre              varchar(200)  NOT NULL,
  ciudad              varchar(120)  NOT NULL,
  reservas            integer       NOT NULL CHECK (reservas >= 0),
  noches              integer       NOT NULL CHECK (noches >= 0),
  ingresos            numeric(14,2) NOT NULL CHECK (ingresos >= 0),
  reservas_booking    integer       NOT NULL CHECK (reservas_booking >= 0),
  reservas_directas   integer       NOT NULL CHECK (reservas_directas >= 0),
  reservas_canceladas integer       NOT NULL CHECK (reservas_canceladas >= 0),
  corrida_id          uuid          NOT NULL,
  generado_en         timestamptz   NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pipeline_dead_letter (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fuente      varchar(20)  NOT NULL,
  clave       varchar(80)  NOT NULL,                    -- clave natural del registro rechazado
  razon       varchar(200) NOT NULL,
  registro    jsonb        NOT NULL,                    -- el registro original, sin tocar
  corrida_id  uuid         NOT NULL,
  veces       integer      NOT NULL DEFAULT 1,          -- cuántas corridas lo han vuelto a rechazar
  visto_en    timestamptz  NOT NULL DEFAULT now(),
  UNIQUE (fuente, clave, razon)
);

CREATE INDEX IF NOT EXISTS ix_pipeline_dl_corrida ON pipeline_dead_letter (corrida_id);

COMMENT ON TABLE pipeline_ocupacion IS 'Reporte de ocupación e ingresos por alojamiento; refleja solo la última corrida del pipeline.';
COMMENT ON TABLE pipeline_dead_letter IS 'Registros rechazados por las reglas de calidad del pipeline, con la razón; para inspección, no se reprocesan solos.';

COMMIT;
