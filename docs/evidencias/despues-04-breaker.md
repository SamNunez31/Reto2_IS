# Hallazgo #4: Booking caído sigue recibiendo tráfico

Después de corregir. Commit `fb2c782` · 2026-12-03T00:13:55.402Z · entorno local desechable (`scripts/evidencia-reto3/docker-compose.evidencia.yml`), Booking simulado.


## A. Booking caído (503): 6 órdenes de 2 noches

```text
Peticiones recibidas por Booking caído: 14 (2.3 por orden; sin breaker se esperan hasta 36 por orden)
Colas: q.posada.stock=0 · q.posada.stock.retry=0 · q.posada.stock.dlq=6
Aperturas del breaker registradas: 3
{"level":"warn","msg":"booking_breaker_abierto","estado":"abierto"}
{"level":"warn","msg":"booking_breaker_abierto","estado":"abierto"}
{"level":"warn","msg":"booking_breaker_abierto","estado":"abierto"}
```

## B. Booking se recupera

```text
Peticiones recibidas tras volver a 200: 2
Colas: q.posada.stock=0 · q.posada.stock.retry=0 · q.posada.stock.dlq=6
{"level":"warn","msg":"booking_breaker_semiabierto","estado":"semiabierto"}
{"level":"warn","msg":"booking_breaker_semiabierto","estado":"semiabierto"}
{"level":"warn","msg":"booking_breaker_semiabierto","estado":"semiabierto"}
{"level":"warn","msg":"booking_breaker_cerrado","estado":"cerrado"}
```

## Resultado

Total de peticiones a Booking caído: **14** para 6 órdenes (con breaker).
