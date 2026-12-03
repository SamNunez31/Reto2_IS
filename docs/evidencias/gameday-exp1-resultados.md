# Game day, experimento 1: se cae `integration` durante una reserva

Ejecutado el 2026-12-02 por Sam, en local (`docker-compose.microservicios.yml`, rama `feature/pipeline-reporte`, commit `cbc3f02`, carpeta `Reto2_gameday`). Datos copiados de la consola; nada estimado.

## Resultado

**La hipótesis se confirma.** Con `integration` detenido, la reserva respondió 201 y quedó CONFIRMED. Los dos eventos quedaron pendientes en `evento_outbox`. Al volver `integration`, ambos se publicaron en la siguiente pasada del job y el total no cambió.

| Medición | Antes | Con falla | Tras revertir |
|---|---|---|---|
| Eventos pendientes en `evento_outbox` | 0 | 2 | 0 |
| Total de filas en `evento_outbox` | 76 | 78 | 78 |
| Estado HTTP de la reserva | — | 201 (`BK-HOTEL-8D10E9D9`, 64 ms, 19:42:36) | — |
| Eventos pendientes | — | `ReservaCreada` (id 79) y `PagoRegistrado` (id 80) | ambos con `publicado_en` = 00:43:45 UTC (19:43:45 local) |
| Segundos hasta quedar en 0 pendientes | — | — | ~9 s tras ejecutar `start integration` (19:43:36 → 19:43:45; el `echo` de la hora precede al `start`, así que es aproximado) |
| Mensajes en `q.posada.auditoria` | no medido | no medido | 0 listos, 0 sin confirmar, 1 consumidor (19:46) |

## Verificación en el bus (19:46, tras revertir)

- `q.posada.auditoria` y `q.posada.notificaciones`: 0 listos, 0 sin confirmar, 1 consumidor cada una. Sus colas `.retry` y `.dlq`: 0.
- Tabla `evento_procesado` (clave primaria `consumidor, evento_id`, así que un consumidor no puede registrar dos veces el mismo evento):

| consumidor | evento_id | procesado_en (UTC) |
|---|---|---|
| auditoria | 79 | 00:43:45.031 |
| notificaciones | 79 | 00:43:45.032 |
| auditoria | 80 | 00:43:45.032 |

  Cada evento aparece una sola vez por consumidor. El evento 80 (`PagoRegistrado`) lo procesó solo `auditoria`; no se comprobó en el código si `notificaciones` no está suscrita a ese tipo, por lo que no se afirma el motivo.
- `q.posada.stock`: **18 mensajes listos y 0 consumidores**. Nadie consume esa cola en este entorno; el log de `reservations` decía `stock_grpc_desactivado` (`STOCK_REST_URL` y `STOCK_GRPC_TARGET` vacíos). No se verificó en el código dónde se registra el consumidor de stock. Estos 18 mensajes no son de este experimento: se acumulan mientras no haya consumidor.

## Qué NO se verificó

- No se midió `q.posada.auditoria` antes ni durante la falla, solo al final.
- No hay captura del panel de RabbitMQ en este documento.
- Una sola ejecución; no se repitió.

## Hallazgos que aparecieron durante la preparación (no provocados)

1. **El entorno local no arranca completo desde cero.** Las composes montan los scripts `01`–`06`, `10` y 4 migraciones, pero no `07_habitaciones_checkout.sql`, `08_cupo_salida_anticipada.sql` ni `09_checkin_reservas_directas.sql`. Con la BD recién creada, `POST /orders/create` respondió 500 (`relation "habitacion" does not exist`, 19:40:50). Se aplicaron los tres scripts a mano y la reserva funcionó. En Supabase están aplicados a mano, por eso en producción no se notaba. Es la misma familia del error de jobs del 25-nov (`checkin_recepcion`).
2. **Los servicios dejan de reintentar la BD a los ~60 s.** Con Postgres no disponible, `catalog` e `integration` reintentaron 9 veces y salieron (`getaddrinfo ENOTFOUND postgres`); Docker los reinició en bucle. No volvieron a conectar hasta recrearlos con `up -d --force-recreate`.
3. **CRLF en `gateway/entrypoint.sh` tras un checkout en Windows** (`core.autocrlf=true`): el gateway entraba en bucle con `exec ...: no such file or directory`. Se añadió `.gitattributes` (`*.sh text eol=lf`) en la rama `docs/cierre-reto3`.
4. **Choque de puertos con el entorno de desarrollo** (5672/15672 y 5433). Se pararon `posada_reto2_rabbit` y `posada_reto2_db` para el experimento.
