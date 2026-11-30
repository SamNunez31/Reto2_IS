# Hallazgo #4: medición pendiente de correr (necesita Docker)

Estado: **código y pruebas unitarias hechos; la medición con contenedores NO se ha corrido** (el entorno donde se implementó no tiene Docker). El script `scripts/evidencia-reto3/04-breaker.cjs` **no se ha ejecutado nunca**: puede necesitar ajustes.

## Cómo medir (en tu PC)
1. En `feature/resiliencia` (sin breaker): `cd backend && npm ci && npm run build`, luego `node scripts/evidencia-reto3/04-breaker.cjs antes`. Genera `docs/evidencias/antes-04-breaker.md`.
2. En `feature/resiliencia-breaker`: lo mismo con `... 04-breaker.cjs despues`. Genera `despues-04-breaker.md`.
3. Comparar «peticiones recibidas por Booking caído» y el cierre del breaker al recuperarse.

## Qué se espera (hipótesis, no medido)
- Sin breaker: hasta 2 noches × 18 = 36 peticiones por orden (hallazgo #3).
- Con breaker: el total debe quedar muy por debajo; el breaker se abre y, tras `BOOKING_BREAKER_SEMIABIERTO_MS` (8 s), una llamada de prueba lo cierra al volver Booking.

## Variables nuevas (todas opcionales)
`BOOKING_BREAKER_UMBRAL=0.5`, `BOOKING_BREAKER_VENTANA_MS=30000`, `BOOKING_BREAKER_MIN_RPS=0.1`, `BOOKING_BREAKER_SEMIABIERTO_MS=8000`, `BOOKING_BULKHEAD_MAX=10`, `BOOKING_BULKHEAD_COLA=200`, `AMQP_PUBLICACION_TIMEOUT_MS=15000`.
