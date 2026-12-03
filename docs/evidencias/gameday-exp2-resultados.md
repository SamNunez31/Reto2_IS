# Game day, experimento 2: mensaje malformado, DLQ, alerta y reproceso

Ejecutado el 2026-12-02 por Sam, en local (`docker-compose.microservicios.yml`, rama `feature/pipeline-reporte`, commit `cbc3f02`). Datos copiados de la consola; las horas son locales (UTC-5) salvo que se indique UTC. Nada estimado.

## Cómo se inyectó

Publicación por la API de gestión de RabbitMQ al exchange `posada.eventos`, clave `ReservaCreada`, cuerpo `esto-no-es-json`, a las 19:49:35 locales. La respuesta esperada era `{"routed":true}`.

## Resultado

**La hipótesis se confirma en lo esencial:** el mensaje roto no provocó un bucle ni tumbó al worker, terminó en la DLQ, se vio en `status`, en el log y en la métrica, y el reproceso lo devolvió a la DLQ.

| Medición | Antes | Tras inyectar | Tras reprocesar `auditoria` |
|---|---|---|---|
| Mensajes en `q.posada.auditoria.dlq` | 0 | 1 | 1 |
| Mensajes en `q.posada.notificaciones.dlq` | 0 | 1 | 1 (no se reprocesó) |
| Mensajes en `q.posada.stock.dlq` | 0 | 0 | 0 |
| `posada_dlq_mensajes` (auditoria / notificaciones / stock) | no medido | 1 / 1 / 0 (consultada entre 19:51 y 19:52) | no medido |
| ¿Cayó el worker? | — | No (`Up 15 minutes`) | No |

Observaciones:

1. **Enrutado a dos colas.** La clave `ReservaCreada` llega a `q.posada.auditoria` y a `q.posada.notificaciones`; ambas registraron un `bus_mensaje_ilegible` (19:49:35) y cada una terminó con 1 mensaje en su DLQ. Una sola línea de error por cola: no hubo reintentos repetidos. Las colas `.retry` estaban en 0 al observar; no se vio el paso intermedio, solo el estado final.
2. **Alerta por log.** `integration` escribió `dlq_con_mensajes` (nivel `error`) a las 19:50:00, unos 25 s después de la inyección, y lo repitió a las 19:51:00, por cada cola con mensajes, con la acción sugerida (`POST /api/v1/admin/events/dlq/<consumidor>/replay`).
3. **Métrica.** `posada_dlq_mensajes{servicio="integration",...}` mostró 1 para `auditoria` y `notificaciones` y 0 para `stock`. Se consultó dentro del contenedor con `http://127.0.0.1:3000/metrics`; con `localhost` falló con `Connection refused` (resolución IPv6 de `wget` de Alpine, no confirmada).
4. **`status` refleja la DLQ.** `GET /api/v1/admin/events/status` mostró `auditoria: 1`, `notificaciones: 1`, `stock: 0`, `outbox` sin pendientes ni fallidos.
5. **Reproceso.** `POST /api/v1/admin/events/dlq/auditoria/replay` (19:51:55) respondió `"DLQ reprocesada", reprocesados: 1, restantes: 0`. A las 19:52:15 el worker había vuelto a registrar `bus_mensaje_ilegible` para `auditoria` (19:51:56 locales) y `status` volvía a mostrar `auditoria: 1`. Es decir, **reprocesar no arregla un mensaje inválido**: vuelve a la DLQ. Hallazgo de usabilidad: la respuesta del endpoint dice "reprocesada" y `restantes: 0` aunque el mensaje falle de nuevo; hay que comprobar `status` después.

## Qué NO se verificó

- No se midió el valor de la métrica antes de inyectar ni después del reproceso.
- No se reprocesó la DLQ de `notificaciones`.
- No se probó un fallo reintentable (solo un mensaje no JSON, que va directo a la DLQ); el camino por la cola `.retry` no se observó.
- La regla de Azure Monitor no existe; solo se verificó que el código emite el log y la métrica.
- `q.posada.stock` seguía con mensajes sin consumidor (ver experimento 1); subió de 18 a 19 entre las 19:46 y las 19:50 sin explicación comprobada.
- Una sola ejecución; no se repitió. No hay captura del panel de RabbitMQ en este documento.
- Para obtener el token ADMIN se usó un script local (`gameday-token-admin.cjs`) firmado con el secreto por defecto del compose, no el flujo de login.
