# Hallazgo #3: eventos de stock perdidos por ack anticipado

Antes de corregir. Commit `09437b0` · 2026-11-30T12:17:42.061Z · entorno local desechable (`scripts/evidencia-reto3/docker-compose.evidencia.yml`), Booking simulado.


## A. Booking responde 503 (tras 4 s)

```text
orders/create: HTTP 201
Booking acaba de recibir la 1.ª petición y aún no respondió (comprobado)
Colas en ese instante: q.posada.stock=0 · q.posada.stock.retry=0 · q.posada.stock.dlq=0
```

Tras agotarse los intentos:
```text
Peticiones recibidas por Booking: 6 (2 noches × 3 intentos), todas respondidas con 503
Colas: q.posada.stock=0 · q.posada.stock.retry=0 · q.posada.stock.dlq=0
Outbox: [{"tipo":"ReservaCreada","publicado":true}]
{"level":"error","msg":"stock_grpc_fallo","item_id":"HTL-1007:HABITACION_EJECUTIVA","date":"2027-01-09","error":"rechazado: HTTP_503 HTTP 503 {}"}
{"level":"error","msg":"stock_grpc_fallo","item_id":"HTL-1007:HABITACION_EJECUTIVA","date":"2027-01-10","error":"rechazado: HTTP_503 HTTP 503 {}"}
```

Booking vuelve a responder 200 y se espera 45 s (más de cuatro veces la espera de 10 s de la cola de reintento):
```text
Reenvíos recibidos: 0
Colas: q.posada.stock=0 · q.posada.stock.retry=0 · q.posada.stock.dlq=0
```

## B. Booking sano: modificar las fechas de una reserva

```text
Creación: Booking recibió 2 actualizaciones
Modificación (2027-01-29 → 2027-02-08): HTTP 200
Outbox: [{"tipo":"ReservaCreada","publicado":true},{"tipo":"ReservaModificada","publicado":true}]
Actualizaciones de stock recibidas en los 20 s siguientes: 0
```

## Resultado

**REPRODUCIDO (A):** tras 6 intentos fallidos la actualización no queda en ninguna cola ni DLQ y no se reenvía.
**REPRODUCIDO (B):** `ReservaModificada` se publica pero Booking no recibe nada: ni las noches liberadas ni las ocupadas.

## Código implicado

- `backend/src/modules/stock-grpc/stock-grpc.service.ts:112-119`: `alEvento` devuelve `void` y no espera a `publicarReserva`.
- `backend/src/modules/jobs/bus-eventos.ts:199-201`: al resolver `await fn(evento)` se hace `ack`.
- `stock-grpc.service.ts:190-216`: tras 3 intentos solo queda un log y un contador; no lanza.
- `stock-grpc.service.ts:54` y `backend/src/modules/jobs/topologia-eventos.ts:40-47`: falta `ReservaModificada` (la emite `database/03_integracion.sql:178`).
