# Hallazgo #2: la orden confirmada no se vuelve a crear

Después de corregir. Commit `87450b3` · 2026-11-30T12:32:12.000Z · entorno local desechable (`scripts/evidencia-reto3/docker-compose.evidencia.yml`), Booking simulado.


## 1. Falla el guardado de la respuesta tras el COMMIT (el caso de «antes»)

```text
1.er intento: HTTP 500 · Idempotent-Replayed=null
Fila de la clave: {"estado_http":null,"marca":true}
GET orders?idempotency_key= : HTTP 200, 1 orden
Reintento: HTTP 201 · Idempotent-Replayed=true
Tercer intento: HTTP 201 · Idempotent-Replayed=true
Mismo orderId en reintento, tercero y listado: true
BD: {"reservas":1,"cobros":1,"cobrado":"156.00"}
```

## 2. El proceso muere después del COMMIT y antes de responder

```text
1.er intento: sin respuesta (ECONNRESET)
Fila de la clave tras reiniciar: {"estado_http":null,"marca":true}
Reintento inmediato (sin esperar 2 min): HTTP 201 · Idempotent-Replayed=true
BD: {"reservas":1,"cobros":1,"cobrado":"156.00"}
```

## 3. La transacción no llega a confirmar: la clave se libera

```text
1.er intento: HTTP 500 · Idempotent-Replayed=null
Fila de la clave: "sin fila" · BD: {"reservas":0,"cobros":0,"cobrado":"0"}
Reintento: HTTP 201 · Idempotent-Replayed=null
BD: {"reservas":1,"cobros":1,"cobrado":"156.00"}
```

## 4. Dos peticiones simultáneas con la misma clave

```text
Estados: 201 · 409 IDEMPOTENCY_IN_PROGRESS
BD: {"reservas":1,"cobros":1,"cobrado":"156.00"}
```

## Resultado

- **CUMPLE:** Fallo tras el COMMIT: 1 reserva y 1 cobro.
- **CUMPLE:** Proceso muerto: el reintento inmediato recupera la orden.
- **CUMPLE:** Rollback: la clave se libera y el reintento crea una sola.
- **CUMPLE:** Concurrencia: 1 reserva y 1 cobro.

## Antes y después (caso 1)

| | Antes | Después |
|---|---|---|
| Fila de la clave tras el fallo | borrada | conservada con la marca |
| Reservas / cobros tras reintentar | 2 / 2 | 1 / 1 |
| `GET orders?idempotency_key=` tras el fallo | no medido (la fila se borraba) | la devuelve |

## Límites

- El primer intento sigue respondiendo 500; es el reintento el que es seguro.
- Un reintento con una clave **nueva** crea otra reserva.
- Solo cubre crear órdenes en v2.
- La fila marcada se purga a las 24 h, como las demás.
- Antes: [`antes-02-duplicados-v2.md`](antes-02-duplicados-v2.md).
