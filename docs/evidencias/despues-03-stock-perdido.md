# Hallazgo #3: ack después de enviar el stock

Después de corregir. Commit `4ee0804` · 2026-11-30T12:24:31.935Z · entorno local desechable (`scripts/evidencia-reto3/docker-compose.evidencia.yml`), Booking simulado.


## (a) Booking sigue caído (503)

```text
orders/create: HTTP 201 en 71 ms (la reserva no espera a Booking)
Con la 1.ª petición aún sin respuesta (4 s): q.posada.stock=1 · q.posada.stock.retry=0 · q.posada.stock.dlq=0  <- el mensaje sigue sin confirmar
```
```text
Peticiones a Booking: 18 (3 vueltas × 2 noches × 3 intentos = 18)
bus_reintento_programado · intento 1 de 3
bus_reintento_programado · intento 2 de 3
bus_mensaje_a_dlq · intento 3 de 3
Tiempo hasta la DLQ: ~37 s
Colas 15 s después: q.posada.stock=0 · q.posada.stock.retry=0 · q.posada.stock.dlq=1
Peticiones nuevas tras llegar a la DLQ: 0
```

## (b) Booking falla una vuelta completa y se recupera

```text
1.ª vuelta: 6 peticiones con 503
Mientras espera el reintento: q.posada.stock=0 · q.posada.stock.retry=1 · q.posada.stock.dlq=1
Reintento (10 s después): 2 peticiones con 200
  entregado: {"item_id":"HTL-1007:HABITACION_EJECUTIVA","available_units":11,"date":"2027-01-29","reason":"ORDER_CREATED"}
  entregado: {"item_id":"HTL-1007:HABITACION_EJECUTIVA","available_units":11,"date":"2027-01-30","reason":"ORDER_CREATED"}
bus_reintento_programado · intento 1 de 3
Colas finales: q.posada.stock=0 · q.posada.stock.retry=0 · q.posada.stock.dlq=1  (el mensaje de la DLQ es el del caso a)
```

## Resultado

**(a) CUMPLE:** tras 3 vueltas el evento queda en `q.posada.stock.dlq` en lugar de perderse.
**(b) CUMPLE:** el evento llega a Booking en el reintento y no queda nada pendiente.

## Antes y después

| | Antes | Después |
|---|---|---|
| Ack con Booking sin responder | ya confirmado | sin confirmar |
| Booking caído: peticiones | 6 | 18 |
| Booking caído: dónde queda el evento | en ninguna cola | `q.posada.stock.dlq` |
| Reenvío al recuperarse (dentro de las 3 vueltas) | 0 | sí |

## Límites

- Lo que llega a la DLQ se reprocesa a mano (hallazgo #5).
- Las modificaciones de fechas siguen sin enviarse: [`pendiente-03-modificaciones.md`](pendiente-03-modificaciones.md).
- Antes: [`antes-03-stock-perdido.md`](antes-03-stock-perdido.md).
