# Cierre de arquitectura — Reto 3 (semanas 12 a 16)

Nodo `NODE_ALO_PEC` · vertical ALOJAMIENTOS · contrato Booking v2.2.0.
Este documento reúne cuatro piezas que pedía el material y que estaban dispersas: justificación ESB vs microservicios, niveles de interoperabilidad, arquitectura final híbrida y procedimiento de alerta de DLQ.
Todo lo que aquí se afirma sale del código y de `DECISIONES.md`. Las celdas marcadas **PENDIENTE (Sam)** requieren una medición o una captura propia y no se rellenan con supuestos.

## 1. ESB vs microservicios: justificación (semana 13)

**Decisión.** No se adopta un ESB. Se usa un *monolito modular desplegado como 4 servicios* detrás de Kong, más un bus de eventos (RabbitMQ) para lo asíncrono. Esta decisión ya está tomada en `ARQUITECTURA_MICROSERVICIOS.md` §3; aquí se compara de forma explícita.

| Criterio | ESB centralizado | Lo que tiene Posada EC | Por qué |
|---|---|---|---|
| Enrutamiento | Dentro del bus, con lógica de negocio | Kong (gateway) + reglas en `rol-servicio.ts`, sin lógica de negocio | El gateway solo enruta y aplica políticas (key-auth, rate limit, correlation-id) |
| Transformación | El ESB convierte formatos | Cada servicio expone el contrato v2.2.0 y el pipeline transforma en `pipelines/reporte/transformar` | Un solo contrato evita traducciones intermedias |
| Mensajería | Cola interna del ESB | RabbitMQ con exchange `posada.eventos`, DLX, cola de reintento con TTL y DLQ por consumidor | Topología declarada en `topologia-eventos.ts` |
| Punto único de fallo | Sí | No: cada servicio se despliega y escala aparte; el gateway sí es punto de entrada único | Se mitiga con réplicas mínimas (ver límite 4 de `ARQUITECTURA_MICROSERVICIOS.md` §11) |
| Costo de cambio | Alto, todo pasa por el bus | Bajo: una imagen, un repositorio, `SERVICE_ROLE` distinto | Patrón *Strangler*: primero se separa despliegue y enrutamiento |

**Cuándo sí convendría un ESB (honestidad).** Con muchos sistemas heredados con protocolos distintos que traducir. Aquí hay un solo consumidor (Booking) y un contrato común, así que el ESB añadiría un componente y un punto de fallo sin resolver un problema que tengamos.

**Patrones de la semana 13 que sí se aplican.**
- *Strangler Fig*: el despliegue se separó primero; los datos siguen compartidos (limitación declarada).
- *Gateway / aggregator ligero*: Kong como fachada única hacia Booking y el marketplace.
- Limitación conocida: los 4 servicios comparten el schema `booking`.

## 2. Niveles de interoperabilidad (semana 12)

| Nivel | Qué significa | Qué hace Posada EC | Dónde está |
|---|---|---|---|
| Técnico | Transporte y protocolo | HTTPS/REST, OpenAPI, gRPC opcional para stock, AMQP interno | `backend/contracts/`, `docs/proto/`, `docs/asyncapi.yaml` |
| Sintáctico | Formato de los datos | JSON, errores RFC 7807 (`problem+json`), eventos CloudEvents, negociación de contenido | `problem.ts`, `negociacion.interceptor.ts` |
| Semántico | Significado compartido | Mapeo a schema.org / JSON-LD; moneda explícita en los eventos (D-06) | `MAPEO_INTEROPERABILIDAD.md`, `DECISIONES.md` D-06 |
| Organizacional | Acuerdos y procesos | Contrato oficial del curso sin editar, `Idempotency-Key` obligatorio en escrituras, auditoría de operaciones críticas | `alojamientos-openapi.yaml`, `IdempotencyKeyGuard` |

**Lo que todavía no se mapea** (declarado en `MAPEO_INTEROPERABILIDAD.md` §5): moneda en importes de respuestas HTTP sueltas (reembolso, penalidad), reseñas, búsqueda y listados, y el feed de eventos v2 hacia schema.org.

## 3. Arquitectura final híbrida

Síncrono para consultas y reservas (el cliente espera respuesta); asíncrono para efectos secundarios (stock, check-in/out) vía outbox.

```mermaid
flowchart LR
  subgraph Clientes
    B[Booking]
    W[Marketplace Angular]
    M[App Flutter]
  end
  B -- "REST v2 · JWT + API key" --> K
  W -- "REST v1 · JWT" --> K
  M -- "REST v1 · JWT · Idempotency-Key" --> K
  K["Kong<br/>key-auth · rate-limit · correlation-id"]
  K -- "síncrono" --> S1[identity]
  K -- "síncrono" --> S2[catalog]
  K -- "síncrono" --> S3[reservations]
  K -- "síncrono" --> S4[integration]
  S1 & S2 & S3 & S4 --> DB[("PostgreSQL · schema booking")]
  S3 -- "reserva + evento en la misma transacción" --> OB[(evento_outbox)]
  S4 -- "publica cada 5 s" --> OB
  S4 -- "AMQP" --> MQ{{"RabbitMQ<br/>posada.eventos"}}
  MQ --> WK[worker-eventos]
  WK -- "breaker + bulkhead + jitter" --> BS[Booking: stock / check-in / check-out]
  MQ -. "agotados los intentos" .-> DLQ[(q.posada.*.dlq)]
```

**Patrón de resiliencia por conexión** (D-04, D-05; `booking-resiliencia.ts`):

| Conexión | Tipo | Patrón | Valor por defecto |
|---|---|---|---|
| Cliente → Kong → servicio | Síncrono | Rate limit por consumidor, `Idempotency-Key`, reintento solo en GET (frontend) | Reintentos GET 2 veces: 1,5 s y 3 s |
| Servicio → BD | Síncrono | Función `fn_*` transaccional; lectura/escritura del outbox en la misma transacción | — |
| Outbox → RabbitMQ | Asíncrono | Tope de intentos por evento y cuarentena (`fallido_en`); plazo de publicación | `OUTBOX_MAX_INTENTOS`=5; plazo 15 s |
| RabbitMQ → worker | Asíncrono | Reintento con TTL y DLQ; consumidores idempotentes (`evento_procesado`) | 3 entregas, 10 s entre ellas |
| Worker/jobs → Booking | Asíncrono | Circuit breaker (cockatiel) + bulkhead + jitter, un breaker por proceso | umbral 0,5; ventana 30 s; semiabierto 8 s; bulkhead 10 + cola 200 |
| Feed `GET /eventos` | Pull | Idempotencia del consumidor | — |

**Límites honestos:** el breaker es por proceso, no global (D-04); no hay orden garantizado entre eventos de una misma reserva (D-05); no hay trazas con spans (OpenTelemetry), solo logs, `X-Correlation-Id` y métricas Prometheus.

**Medición del breaker (2026-12-02, una corrida, 6 órdenes de 2 noches, Booking simulado con 503).** Evidencia: `evidencias/antes-04-breaker.md` (commit `56c4ae3`) y `evidencias/despues-04-breaker.md` (commit `fb2c782`).

| | Sin breaker | Con breaker |
|---|---|---|
| Peticiones a Booking caído | 108 (18,0 por orden) | 14 (2,3 por orden) |
| Aperturas del breaker registradas | 0 | 3 |
| Órdenes en `q.posada.stock.dlq` | 6 | 6 |
| Peticiones tras volver Booking a 200 | 2 | 2 |

Lectura: el tráfico hacia Booking caído bajó un 87 %. La hipótesis previa (hasta 36 por orden) no se cumplió: sin breaker se midieron 18. El breaker no evita que las 6 órdenes terminen en la DLQ; eso se resuelve con el reproceso (sección 4). Es una sola corrida, sin medir variación. El log del «después» muestra 3 aperturas y 3 semiabiertos pero un solo cierre; no se ha investigado la causa.

## 4. Alerta de DLQ: qué emite el código y qué falta

**Ya está en el código** (`operacion-eventos.ts`, D-05). Cada minuto un job de solo lectura:
- fija el gauge `posada_dlq_mensajes{consumidor}`, y también `posada_outbox_pendientes` y `posada_outbox_fallidos`;
- escribe un log `error` con el evento `dlq_con_mensajes` cuando una DLQ tiene mensajes, e `outbox_con_fallidos` si hay eventos en cuarentena.

**No está hecho:** la notificación. El código no envía correos; la alerta real sería una regla de Azure Monitor sobre ese log (decisión D-05). **PENDIENTE (Sam):** crearla si se quiere demostrar.

Procedimiento sugerido (a verificar en el portal; los nombres de pantalla pueden variar):
1. Antes de crear nada, revisar **Cost Management**: las reglas de alerta sobre logs se facturan por regla y la ingesta de logs por GB.
2. Confirmar que los logs de las Container Apps llegan a un workspace de Log Analytics.
3. Consulta base sobre ese workspace, filtrando el texto `dlq_con_mensajes` en los logs del contenedor del servicio `integration`.
4. Crear una regla de alerta sobre esa consulta con un grupo de acción por correo.
5. Para probarla, dejar un mensaje en una DLQ y comprobar que llega el correo.

**Reacción cuando suene** (rutas solo ADMIN, servicio `integration`):
- `GET /api/v1/admin/events/status` para ver el estado;
- `POST /api/v1/admin/events/dlq/:consumidor/replay` para reprocesar (cuerpo opcional `{limite}`, 1–500, por defecto 100);
- `POST /api/v1/admin/events/outbox/retry` para reactivar eventos en cuarentena.

El reproceso es seguro porque los consumidores son idempotentes.
