# Hallazgo #2: reserva y pago duplicados en /api/v2

Antes de corregir. Commit `a4845e3` · 2026-11-30T12:27:41.085Z · entorno local desechable (`scripts/evidencia-reto3/docker-compose.evidencia.yml`), Booking simulado.


## Control: sin fallo, repetir la misma Idempotency-Key no duplica

```text
1.er intento: HTTP 201
2.º intento:  HTTP 201 · Idempotent-Replayed=true · mismo orderId=true
BD: {"reservas":1,"cobros":1,"cobrado":"156.00"}
```

## Fallo inyectado: falla el UPDATE de booking.idempotencia tras el COMMIT

```text
1.er intento: HTTP 500 (el cliente cree que falló)
BD tras el error: {"reservas":1,"cobros":1,"cobrado":"156.00"}
Filas de la clave en idempotencia: 0 (se borró)
```

## El cliente reintenta con la MISMA clave y el MISMO cuerpo

```text
2.º intento: HTTP 201 · Idempotent-Replayed=null
BD: {"reservas":2,"cobros":2,"cobrado":"312.00"}
```

## Resultado

**REPRODUCIDO:** una sola intención de compra dejó 2 reservas y 2 cobros (USD 312.00).

## Código implicado

- `backend/src/common/idempotencia/idempotencia.interceptor.ts:53-60`: el UPDATE va después de que el servicio ya confirmó; su error cae en `registrarError`.
- `idempotencia.interceptor.ts:121-123`: un error no mapeado borra la clave.
- `backend/src/modules/alojamientos-v2/alojamientos-v2.service.ts:367-383`: cada ejecución inserta una reserva y un pago sin comprobar `saga_id` ni la cotización.
