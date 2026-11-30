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

## D-04. Circuit breaker, bulkhead y jitter hacia Booking (hallazgo #4)

- **Decisión:** todo el tráfico saliente a Booking (stock, check-in y check-out) pasa por un breaker y un bulkhead compartidos (`backend/src/common/resiliencia/booking-resiliencia.ts`, librería `cockatiel`). Los reintentos de stock usan jitter. La publicación a RabbitMQ tiene plazo (`AMQP_PUBLICACION_TIMEOUT_MS`, 5000 ms).
- **Por qué cockatiel 3.x:** la 4.x es solo ESM y el backend compila a CommonJS. Se eligió librería (y no código propio ni Kong) por ser el patrón que enseña la semana 15 y porque Kong no cubre las llamadas del worker y de los jobs hacia Booking.
- **Qué cuenta como fallo:** red, timeout, 5xx, 408 y 429. Los 4xx definitivos (404, 409...) no abren el breaker.
- **Con el breaker abierto:** el envío de stock falla al instante con el mismo error recuperable de antes (el bus reintenta y, agotados los intentos, va a `q.posada.stock.dlq`); `reintentarPendientes` de check-in y check-out no reclama filas ni gasta intentos.
- **Valores iniciales:** umbral 0,5, ventana 30 s, mínimo 0,1 llamadas por segundo, semiabierto a los 30 s, bulkhead de 10 con cola de 50. Son una propuesta sin calibrar: se ajustan con `docs/evidencias/pendiente-04-medicion.md`.
- **Fuera de alcance:** el jitter de check-in y check-out (su espera la calcula SQL), el `sync` de 160 s (espera la respuesta del docente) y `statement_timeout` en la BD.
- **Límite conocido:** un mensaje que RabbitMQ confirme después del plazo puede duplicarse al reintentar; los consumidores son idempotentes (`evento_procesado`).
