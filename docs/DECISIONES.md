# Decisiones

Decisiones ya tomadas al inicio del Reto 3.

## D-01. Microservicios con ingress external en Azure Container Apps Express

- **Decisión:** los microservicios se exponen con ingress `external`.
- **Motivo:** medida temporal para recuperar el servicio.
- **Objetivo:** volver a ingress `internal` o, si no es viable, exigir `SERVICE_API_KEY` en cada servicio.
- **Revisión:** Fase 4.
- **Causa de la regresión del ingress internal:** no demostrada.
- **Estado en el repositorio:** `scripts/desplegar-microservicios-azure.sh` todavía despliega identity, catalog, reservations e integration con `--ingress internal` (el gateway, `external`). El script no refleja esta medida.

## D-02. Una sola imagen Docker desplegada como 4 roles

- **Decisión:** la misma imagen del backend se despliega como identity, catalog, reservations e integration, diferenciados por `SERVICE_ROLE`.
- **Detalle:** las rutas de cada rol se definen en `backend/src/common/middleware/rol-servicio.ts`; sin `SERVICE_ROLE` (o con `all`) funciona como monolito. El worker de eventos usa esa misma imagen con otro comando (`dist/worker-eventos`).

## D-03. RabbitMQ con outbox, idempotencia y DLQ

- **Decisión:** los eventos se escriben en `evento_outbox` y se publican en RabbitMQ; los consumidores son idempotentes mediante la tabla `evento_procesado`; los fallos se reintentan y terminan en una cola `.dlq`.
- **Detalle:** `docs/RABBITMQ.md`.
- **Límite conocido:** el evento se marca como procesado después de ejecutar la acción, así que un reintento puede repetirla.
