# Hallazgo #4: Booking caído sigue recibiendo tráfico

Antes de corregir. Commit `56c4ae3` · 2026-12-03T00:09:07.501Z · entorno local desechable (`scripts/evidencia-reto3/docker-compose.evidencia.yml`), Booking simulado.


## A. Booking caído (503): 6 órdenes de 2 noches

```text
Peticiones recibidas por Booking caído: 108 (18.0 por orden; sin breaker se esperan hasta 36 por orden)
Colas: q.posada.stock=0 · q.posada.stock.retry=0 · q.posada.stock.dlq=6
Aperturas del breaker registradas: 0
```

## B. Booking se recupera

```text
Peticiones recibidas tras volver a 200: 2
Colas: q.posada.stock=0 · q.posada.stock.retry=0 · q.posada.stock.dlq=6
```

## Resultado

Total de peticiones a Booking caído: **108** para 6 órdenes (sin breaker).
