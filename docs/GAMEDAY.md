# Game day — 2 experimentos (Reto 3, Fase 6)

Guion para ejecutar tú; yo no corrí nada de esto. Los dos experimentos son **locales** (Docker). Cada uno trae hipótesis, cómo inyectar la falla, qué observar, cómo revertir y una tabla de resultados para llenar con lo que veas. Guarda capturas de cada paso.

Prerrequisitos: migraciones aplicadas (`docs/PENDIENTES_RETO3.md` B.2) y el entorno de 4 servicios:

```powershell
docker compose -f docker-compose.microservicios.yml up -d
docker compose -f docker-compose.microservicios.yml ps      # todos "running"/"healthy"
```

Gateway: `http://localhost:8080` · RabbitMQ: `http://localhost:15672` (guest/guest) · BD: contenedor `posada_reto2_db`.

> **Corrección (2026-12-02):** el compose de microservicios tiene su **propio** Postgres, con nombre `<carpeta>-postgres-1` (p. ej. `reto2_gameday-postgres-1`). El contenedor `posada_reto2_db` de abajo es el del compose de desarrollo y **no** es el que usan los 4 servicios. En los comandos de este guion, cambia `posada_reto2_db` por el contenedor de Postgres del compose de microservicios (ver `docker compose -f docker-compose.microservicios.yml ps`).

Si algún comando no coincide con tu entorno (nombre de contenedor, puerto), anótalo en la tabla de resultados en vez de ajustarlo en silencio.

---

## Experimento 1 — Se cae `integration` en medio de una reserva

**Hipótesis:** la reserva se completa igual (la escritura y el evento quedan en la misma transacción, patrón outbox). Mientras `integration` está caído, el evento queda pendiente en `evento_outbox`; al volver, se publica solo y nada se pierde ni se duplica.

**Por qué importa:** `integration` es el único servicio que publica el outbox (`JOBS_ENABLED` solo corre ahí). Su caída no debe tumbar la venta.

### Pasos

1. **Línea base.** Cuenta los eventos pendientes:
   ```powershell
   docker exec posada_reto2_db psql -U postgres -d posada_reto2 -c "SELECT count(*) FILTER (WHERE publicado_en IS NULL) AS pendientes, count(*) AS total FROM booking.evento_outbox;"
   ```
2. **Inyectar la falla.**
   ```powershell
   docker compose -f docker-compose.microservicios.yml stop integration
   ```
3. **Hacer una reserva** por el gateway (app Angular apuntando a `localhost:8080`, o `node scripts/prueba-v2.cjs` con tu `SERVICE_API_KEY`). Anota la hora, el código `BK-…` y el estado HTTP.
4. **Observar.** Repite la consulta del paso 1: `pendientes` debe haber subido y la reserva debe existir. En RabbitMQ (`Queues`) no debe llegar ningún mensaje nuevo.
5. **Revertir.**
   ```powershell
   docker compose -f docker-compose.microservicios.yml start integration
   ```
6. **Esperar ~10 s** (el job corre cada 5 s) y repetir la consulta: `pendientes` vuelve al valor de la línea base y la cola `q.posada.auditoria` recibe el evento.

### Criterio

- La reserva responde 2xx con `integration` caído: **sí / no**.
- El evento queda pendiente y luego se publica una sola vez: **sí / no**.
- Si algo de lo anterior falla, es un hallazgo: anótalo tal cual, no lo ajustes.

| Medición | Antes | Con falla | Tras revertir |
|---|---|---|---|
| Eventos pendientes en `evento_outbox` | | | |
| Estado HTTP de la reserva | — | | — |
| Mensajes en `q.posada.auditoria` | | | |
| Segundos hasta quedar en 0 pendientes | — | — | |

### Variante en Azure (opcional, no la hagas sin decidirlo)

Bajar `posada-integration` a `--min-replicas 0` no garantiza que se apague: con ingress `external`, una petición HTTP la vuelve a levantar. No lo verifiqué. Si la haces, anota el estado real de las réplicas antes y después, y revierte con `--min-replicas 1`.

---

## Experimento 2 — Mensaje malformado: reintentos, DLQ y alerta

**Hipótesis:** un mensaje que no es JSON no se procesa en bucle. Va a la cola de reintento, vuelve, y tras 3 intentos o por no ser JSON queda en `q.posada.<consumidor>.dlq`. El estado de administración y las métricas lo reflejan, y se puede reprocesar.

### Pasos

1. **Línea base** de la DLQ (necesitas un token ADMIN: inicia sesión con tu cuenta administradora en `POST /api/v1/auth/login`):
   ```powershell
   curl.exe -s -H "Authorization: Bearer $TOKEN" http://localhost:8080/api/v1/admin/events/status
   ```
2. **Inyectar el mensaje malformado** con la API de gestión de RabbitMQ:
   ```powershell
   curl.exe -s -u guest:guest -H "content-type: application/json" -X POST http://localhost:15672/api/exchanges/%2F/posada.eventos/publish -d '{"properties":{},"routing_key":"ReservaCreada","payload":"esto-no-es-json","payload_encoding":"string"}'
   ```
   La respuesta esperada es `{"routed":true}`. Si dice `false`, la topología no está declarada: levanta el worker primero.
3. **Observar** (espera ~30 s por la cola de reintento de 10 s):
   - Panel de RabbitMQ → `Queues`: mensaje en `q.posada.auditoria.dlq` y/o `q.posada.notificaciones.dlq`.
   - Repite `GET /api/v1/admin/events/status`: la cuenta de DLQ subió.
   - Logs del worker: `docker compose -f docker-compose.microservicios.yml logs worker-eventos --tail 50`.
   - Métrica `posada_dlq_mensajes`: lo emite `integration` cada minuto; ábrelo en su `/metrics` (con `METRICS_TOKEN` si lo definiste) y busca el nombre.
   - Log nivel `error` `dlq_con_mensajes` (la alerta que hoy existe; la regla de Azure Monitor **no está creada**).
4. **Reprocesar** (para ver el camino de recuperación):
   ```powershell
   curl.exe -s -H "Authorization: Bearer $TOKEN" -H "content-type: application/json" -X POST http://localhost:8080/api/v1/admin/events/dlq/auditoria/replay -d '{"limite":10}'
   ```
   Un mensaje que no es JSON volverá a la DLQ: eso es lo esperado y confirma que **reprocesar no arregla un mensaje roto**; hay que descartarlo o corregirlo. Anótalo.
5. **Limpiar:** purga las colas `.dlq` desde el panel de RabbitMQ (no hay endpoint de purga, está en los límites conocidos).

### Criterio

- El mensaje no provoca un bucle ni tumba al worker: **sí / no**.
- Termina en la DLQ y se ve en `status`, métricas y log: **sí / no**.
- El reproceso devuelve el mensaje a la DLQ: **sí / no**.

| Medición | Antes | Tras inyectar | Tras reprocesar |
|---|---|---|---|
| Mensajes en `q.posada.auditoria.dlq` | | | |
| Mensajes en `q.posada.notificaciones.dlq` | | | |
| Valor de `posada_dlq_mensajes` | | | |
| ¿Cayó el worker? | | | |

---

## Cierre

Con lo observado, redacta tú (en `docs/BITACORA_IA.md` o el informe) qué confirmó o desmintió cada hipótesis. Lo que salga distinto de lo esperado es el material más valioso del Criterio 2: descríbelo con tus capturas.

**Límites de este guion:** no probé ninguno de los comandos; la API de gestión, los nombres de cola y las métricas salen de `docs/RABBITMQ.md` y del código. No cubre Azure ni Supabase.
