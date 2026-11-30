# Hallazgo #5: tope del outbox, vigilancia de la DLQ y reproceso con RBAC

## Por qué
- Hoy un fallo de publicación revierte el lote completo del outbox y no hay tope: un evento que nunca se publica bloquea y se republica cada 5 s para siempre.
- La DLQ (`q.posada.<c>.dlq`) solo deja un log: nadie se entera de que hay mensajes muertos y reprocesarlos es manual en el panel de RabbitMQ.

## Decisiones (mías; se anotan en D-05)
1. **Tope por evento en la BD** (`database/migracion_outbox_tope.sql`, idempotente, en transacción): columnas `intentos_publicacion`, `ultimo_error`, `fallido_en`. El job deja de usar `Promise.all` que revierte todo: marca como publicados los que sí salieron y cuenta el fallo solo del que falló.
2. **Solo cuentan los fallos del evento, no los del broker.** Si RabbitMQ está caído o no confirma a tiempo (error de infraestructura), no se gasta intento: de lo contrario una caída de 30 s dejaría todo el outbox en cuarentena. Si ningún evento del lote salió, se lanza el error como hoy (el lote queda pendiente).
3. Al llegar a `OUTBOX_MAX_INTENTOS` (por defecto 5) el evento queda en cuarentena (`fallido_en`) y el job deja de tomarlo.
4. **Vigilancia de la DLQ:** cada minuto (solo en `integration`/monolito) se leen los mensajes de cada `.dlq` y los pendientes/fallidos del outbox; se registran como gauges en `/metrics` y, si hay mensajes, un log `error` (`dlq_con_mensajes`) que sirve de alerta. La notificación real (correo) es una regla de Azure Monitor sobre ese log: se documenta, no se crea desde el código.
5. **Rutas nuevas (ADMIN, bajo `/api/v1/admin/events/`, ya asignadas al servicio `integration`, no cambia `rol-servicio.ts`):**
   - `GET /admin/events/status` → outbox (pendientes, fallidos) y mensajes por DLQ.
   - `POST /admin/events/dlq/:consumidor/replay` (cuerpo opcional `{limite}` 1..500, por defecto 100) → reprocesa a la cola principal de ese consumidor, con confirmación del broker, y deja `x-intentos` en 0. No exige `Idempotency-Key`: repetirlo es inofensivo (los mensajes ya salieron de la DLQ).
   - `POST /admin/events/outbox/retry` → saca de cuarentena los eventos fallidos.
   Cada reproceso queda en el log con el `sub` del administrador.

## Alcance
- Aditivo: no se cambian rutas, contratos ni respuestas existentes. Las rutas nuevas sí amplían `posada-ec-openapi.yaml` (se regenera con `contract:export`).
- Fuera de alcance: alertas dentro de CloudAMQP, purga de DLQ, reproceso individual por mensaje.

## Límites conocidos
- Al publicar parcialmente el lote, un evento en reintento puede salir después de otros del mismo agregado; los consumidores ya son idempotentes pero el orden entre eventos de una misma reserva no está garantizado mientras uno está fallando.
- Hay que aplicar la migración antes de desplegar el código (consulta las columnas nuevas).
