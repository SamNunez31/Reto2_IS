# Mensajería con RabbitMQ (Posada EC)

RabbitMQ es **obligatorio**: sin `AMQP_URL` el backend y el worker no arrancan. Solo las pruebas automáticas usan `BUS_MODO=memoria`.

## Flujo de un evento

```
Trigger en BD ──► evento_outbox ──► job publicar-outbox (cada 5 s) ──► exchange posada.eventos (topic)
                                                                              │ routing key = tipo
                                              ┌───────────────────────────────┴───────────────────────┐
                                    q.posada.auditoria (#)                         q.posada.notificaciones (ReservaCreada, Confirmada,
                                              │                                      Cancelada, Rechazada, Expirada, EstanciaCompletada)
                                              └──────────────► worker-eventos (proceso independiente) ◄┘
```

1. Los triggers de la BD escriben el evento en `evento_outbox` dentro de la misma transacción del negocio (patrón **outbox**).
2. El job `publicar-outbox` publica con **confirmación del broker** (publisher confirms) y recién entonces marca `publicado_en`. Si RabbitMQ no confirma, el evento queda pendiente y se reintenta.
3. El **worker** (`npm run worker:eventos`) consume de cada cola con ack manual. Es un proceso aparte: si cae, los eventos esperan en las colas.

## Topología (se declara igual en publicador y worker)

| Elemento | Nombre | Detalle |
|---|---|---|
| Exchange de eventos | `posada.eventos` | topic, durable |
| Exchange de errores | `posada.eventos.dlx` | direct, durable |
| Cola principal | `q.posada.<consumidor>` | durable; rechazados → DLX con clave `<consumidor>.dlq` |
| Cola de reintento | `q.posada.<consumidor>.retry` | TTL 10 s; al vencer vuelve a la cola principal |
| Cola muerta (DLQ) | `q.posada.<consumidor>.dlq` | mensajes que agotaron 3 intentos o no son JSON |

Consumidores: `auditoria` (todos los eventos) y `notificaciones` (eventos de reserva, simulada por log).

## Garantías

- **Entrega al menos una vez** (mensajes persistentes, colas durables, ack manual, `prefetch` 10).
- **Idempotencia persistente**: tabla `evento_procesado (consumidor, evento_id)`. Un duplicado se ignora y se registra `evento_duplicado_ignorado`.
- **Reintentos**: máx. 3 intentos con espera de 10 s; luego DLQ.
- **Reconexión automática** de amqplib; al reconectar se vuelve a declarar la topología y a consumir.
- **Trazabilidad**: `messageId` = id del evento, `correlationId` = correlación del flujo (id de la reserva) y, si el evento nació de una petición HTTP, cabecera `x-traza-id` y campo `traza_id` del cuerpo con su `X-Correlation-Id` (ver D-07).

## Operar la DLQ y el outbox (ADMIN)

- `GET /api/v1/admin/events/status`: eventos pendientes y en cuarentena del outbox, y mensajes en cada `q.posada.<c>.dlq`.
- `POST /api/v1/admin/events/dlq/{consumidor}/replay` (`auditoria`, `notificaciones` o `stock`; cuerpo opcional `{"limite": 100}`): devuelve esos mensajes a la cola principal con los intentos en 0. Solo avanza el ack cuando RabbitMQ confirmó el reenvío.
- `POST /api/v1/admin/events/outbox/retry`: saca de cuarentena los eventos que superaron `OUTBOX_MAX_INTENTOS` (5). Requiere `database/migracion_outbox_tope.sql`.
- Alerta: cada minuto `integration` escribe `dlq_con_mensajes` / `outbox_con_fallidos` (nivel `error`) y publica `posada_dlq_mensajes`, `posada_outbox_pendientes`, `posada_outbox_fallidos` en `/metrics`. Para recibir un correo se crea en Azure Monitor una regla de alerta de log sobre `"msg":"dlq_con_mensajes"`.

## Cómo ejecutarlo

```bash
# 1) Tabla de idempotencia (BD local y Supabase)
psql "$DATABASE_URL" -f database/10_evento_procesado.sql
# 2) Dos terminales en backend/
npm run start:dev        # API + publicador (job outbox)
npm run worker:eventos   # consumidores
```

En producción: `AMQP_URL` como variable de entorno secreta (Azure) y `npm run start:worker` (`node dist/worker-eventos`) como proceso aparte.

## Cómo comprobarlo en el panel (CloudAMQP / localhost:15672)

- *Exchanges*: `posada.eventos` y `posada.eventos.dlx`.
- *Queues*: las colas `q.posada.*` (principal, `.retry`, `.dlq`).
- *Connections*: una del API y una del worker.
- Cancela una reserva → en la cola `q.posada.notificaciones` aparece actividad y el log del worker muestra `notificacion_simulada`.
- Para ver la DLQ: detén la BD, genera un evento y observa cómo tras 3 intentos el mensaje llega a `.dlq`.

Contrato de los eventos: `docs/asyncapi.yaml`.
