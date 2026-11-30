# Pipeline de reporte de ocupación e ingresos (semana 14)

Script `npm run pipeline:reporte` (`backend/src/pipelines/reporte/`). Es un ETL pequeño y real: sirve como evidencia de integración de datos sin montar infraestructura nueva.

## Qué hace

1. **Extrae solo por API** (`GET /api/v1/admin/accommodations`, `GET /api/v1/host/orders`, paginadas, con Bearer de un ADMIN y `X-Correlation-Id` = id de la corrida). Nunca lee la BD de otro servicio: si renombran una columna, el contrato de la API protege al pipeline.
2. **Valida calidad** (`calidad.ts`). Un registro que falla **no se corrige**: va a `pipeline_dead_letter` con la razón y el registro original.
3. **Consolida** (`transformar.ts`) a un modelo canónico: una fila por alojamiento (reservas vigentes, noches, ingresos, canal Booking vs directo, canceladas). Los importes se suman en centavos.
4. **Carga** (`repositorio-pg.ts`) en una transacción, con upsert por clave natural (`alojamiento_codigo`): repetir la corrida deja el mismo reporte. La tabla refleja solo la última corrida.
5. **Publica `pipeline.reporte.completado`** en el outbox, que el job de siempre lleva a `posada.eventos`. El evento solo se encola si la carga terminó.

## Reglas de calidad

| Regla | Qué pasa |
|---|---|
| Fecha con formato inválido o imposible (`2027-02-30`) | Dead-letter + alerta. Nunca se asume una fecha. |
| Salida no posterior a entrada | Dead-letter + alerta. |
| Total ≤ 0 o no numérico | Dead-letter + alerta. Nunca se sustituye por un promedio. |
| Alojamiento fuera del catálogo | Dead-letter + alerta. |
| Duplicado por clave natural (`codigo` de reserva) | Se descarta conservando el primero; se cuenta en el evento. |

La alerta es un log `error` (`pipeline_reporte_rechazos`) con la corrida y las razones. No hay notificación externa. Un 100 % de registros válidos durante meses sería mala señal: significaría reglas demasiado permisivas.

## Evento de cierre

`pipeline.reporte.completado` (nombre semántico, no `terminado`). `agregado = reporte`; `agregado_id = correlacion_id = corrida_id`. Payload en `backend/contracts/events/posada-events-asyncapi.yaml` (`PipelineReportePayload`). Lo recibe el consumidor `auditoria` (enlace `#`).

## ETL o ELT

**ETL.** El volumen es pequeño y la transformación (validar, descartar, consolidar) conviene hacerla antes de cargar, para que lo inválido no llegue al destino. ELT tendría sentido con un almacén que transforme dentro de sí (BigQuery, Snowflake); aquí el destino es el mismo Postgres administrado.

## Por qué no Airflow, Dagster ni Debezium

- Sobre-ingeniería para una fuente de cientos de filas: costo y operación sin beneficio visible.
- La BD es Supabase (Postgres administrado): no se puede habilitar la replicación lógica que Debezium necesita.
- No hay Kafka. El outbox + RabbitMQ ya cubren el aviso de cambios a nivel de aplicación.
- Un cron del despliegue (o una ejecución manual) es suficiente. Un orquestador se justificaría con varias fuentes dependientes entre sí y reintentos por tarea.

## Qué pasaría con 10 fuentes

El `if (fuente === …)` dentro de `transformar()` sería un mini-monolito. Habría que escribir **un adaptador de mapeo por fuente** hacia el modelo canónico (como `booking-adapter.ts` para Booking), definir el esquema canónico como contrato versionado y pasar a un orquestador con una tarea por fuente. Con fuentes casi en tiempo real el sondeo por fecha deja de ser viable y haría falta CDC. La dead-letter con alerta seguiría siendo lo que evita el punto ciego de calidad.

## Operación

```
# BD: aplicar database/migracion_pipeline_reporte.sql (idempotente; añade 2 tablas)
export DATABASE_URL=postgres://...
export PIPELINE_API_BASE=https://<gateway>
export PIPELINE_API_TOKEN=<JWT de un ADMIN>      # o PIPELINE_ADMIN_EMAIL + PIPELINE_ADMIN_PASSWORD
npm run pipeline:reporte
```

Salida 0 si terminó y encoló el evento; 1 si falló (no se publica el evento de éxito). Si el evento no pudo encolarse pero el reporte sí se cargó, repetir la ejecución es seguro (carga idempotente).

## Límites

- No hay endpoint que exponga el reporte (solo la tabla). Pendiente.
- La carga y el evento no son una sola transacción: ver arriba.
- Solo extrae reservas de alojamientos del admin dueño del catálogo (`/host/orders`).
- No hay programación automática: se ejecuta a mano o con el cron del despliegue.
- Probado con pruebas unitarias y con el SQL en PGlite (Postgres en WebAssembly); no contra Supabase ni contra la API desplegada.
