# Reto 3 · Fase 1: auditoría de brechas

Fecha: 2026-11-28 · Rama: `docs/auditoria-reto3` · Base: `f86a727`

## Cómo leer este documento

- **Solo lectura de código.** No se ejecutaron pruebas, builds ni llamadas a Azure, Booking, Kong o RabbitMQ. Todo comportamiento en ejecución o desplegado que no se deduce del código figura como **NO VERIFICADO**.
- La lectura la hizo un subagente (Haiku). Los hallazgos marcados con **✔✔** se contrastaron en una segunda pasada; el resto tiene una sola pasada y conviene abrir la cita antes de corregir.
- **Esfuerzo**: S (menos de 1 día), M (1 a 3 días), L (más de 3 días). Es una estimación.
- **Riesgo de contrato**: probabilidad de que cerrar la brecha rompa lo que consumen Angular, Flutter o Booking (Bajo / Medio / Alto). También es una estimación.
- Abreviaturas de ruta: `B/` = `backend/src/` · `F/` = `frontend/src/app/` · `M/` = `B/modules/` · `C/` = `B/common/`.

## Avisos previos

1. **Posible toma de cuentas: resuelto** en el commit `28dcdf7`; configuración de Azure verificada por el equipo (`APP_ENV=production`, `NODE_ENV=production`). Detalle en el Top 10, hallazgo 1. Las filas de A describen el código anterior a la corrección.
2. **El script y la decisión D-01 no coinciden**: `scripts/desplegar-microservicios-azure.sh:59,65-68` despliega los 4 servicios con ingress `internal`; `docs/DECISIONES.md:5-12` dice que hoy están en `external`. Esta auditoría asume `external`. El estado real en Azure está NO VERIFICADO.
3. **`CLAUDE.md` difiere del código** en cuatro puntos: RabbitMQ publica la fila en JSON plano, no CloudEvents (`M/jobs/bus-eventos.ts:123`); el bus en memoria se activa con `BUS_MODO=memoria`, no con `AMQP_URL` vacío (`bus-eventos.ts:32-34,72-78`); `X-Correlation-Id` no llega de extremo a extremo (ver F); la observabilidad del frontend usa la clave `posadaec-observability:v1` y 200 eventos, no 300 (`F/core/services/observabilidad.service.ts:12-17`).

---

## A. Rutas por SERVICE_ROLE y su protección

### A.1 Inventario por rol

Reparto: `C/middleware/rol-servicio.ts:14-41` (✔✔). "JWT" = guard global (`B/app.module.ts:45-50`). `X-API-Key` (`SERVICE_API_KEY`) solo vale en `/api/v2` y concede `read book cancel inventory` (`C/auth/guards.ts:13,44-62`). **`X-Service-Name` no lo exige nadie**: solo se emite en la respuesta (`rol-servicio.ts:63`).

| Rol | Sin credenciales | JWT sin scope ni rol | JWT o API key con scope | JWT + rol ADMIN |
|---|---|---|---|---|
| Todos | `GET /health`, `GET /api/v2/alojamientos/health` (sin límite de peticiones), `GET /metrics` (token solo si `METRICS_TOKEN` está definido) | — | — | — |
| identity | `POST /api/v1/auth/{register,login,forgot-password,reset-password}` (5/min) | `GET, PATCH /api/v1/me` | `GET /api/v2/clientes` (read), `POST /api/v2/clientes` (book) | `/api/v1/admin/users*` |
| catalog | v1 `POST search, details, chains, constants, reviews, reviews/scores`; v2 `GET /alojamientos, /tipos, /categorias, /:id, /:id/habitaciones, /:id/reviews, /:id/resenas`, `POST /search` | `POST /api/v1/orders/:id/review`, `POST /api/v2/alojamientos/:id/{reviews,resenas}` | `POST /api/v1/details/changes` (read) | `host/accommodations*` (salvo `units`), `host/reviews*`, `admin/accommodations*`, `admin/catalogs*` |
| reservations | v1 `POST availability, bulk-availability`; v2 `POST /availability`, `GET /:id/{availability,disponibilidad}` | `GET /api/v1/me/orders`, `GET /api/v1/orders/:id/{invoice,timeline,cancel-preview}`, `GET /api/v2/alojamientos/reservations` | v1 `orders/preview, create, :id, modify, cancel`; v2 `orders*`, `reservas*`, check-in/checkout (scope checkin: solo JWT), `:id/inventario` (inventory: solo API key); `early-checkin` (admin) | `host/orders*`, `host/units*`, `host/income`, `host/accommodations/:codigo/units`, `admin/{taxes,indicators,sales-by-city,top-accommodations}` |
| integration | — | — | `/api/v1/webhooks*` (webhooks: solo ADMIN), `GET /api/v2/alojamientos/eventos` (inventory), `promociones/contrato` (GET read, PUT admin) | `admin/events`, `admin/jobs/:nombre/ejecutar` |

Swagger (`/api/docs`, `-json`) responde 404 en los cuatro roles porque no casa con ninguna regla; solo existe en monolito (`rol-servicio.ts:43-59`, `B/swagger.ts:55-58`). No hay rutas de debug ni gRPC de servidor en producción.

### A.2 Qué no exige nada y sería alcanzable directo (con ingress external)

Las de la columna "Sin credenciales", más `/metrics` si el token está vacío. El script genera `METRICS_TOKEN` (`desplegar-microservicios-azure.sh:35,41`); si el despliegue vigente lo tiene está NO VERIFICADO. Llamando directo se pierden además los límites de Kong (240/min por IP y 200 KB: `gateway/kong.tmpl.yml:163-168`).

### A.3 Brechas

| Elemento | Existe hoy | Dónde | Brecha | Esfuerzo | Riesgo contrato |
|---|---|---|---|---|---|
| Token de recuperación oculto fuera de desarrollo ✔✔ (**resuelto en `28dcdf7`**) | sí | `M/auth/auth.service.ts:104-105`; `M/auth/auth.controller.ts:50-52`; `backend/Dockerfile:12`; script `:32,62` | Solo mira `APP_ENV`; el script y el Dockerfile fijan `NODE_ENV`. Además la respuesta distinta revela qué correos existen. `render.yaml:15-16` sí fija `APP_ENV` | S | Bajo (la pantalla de Angular que lee `enlace_simulado` no está enrutada; ver Top 10, hallazgo 1) |
| Control de acceso entre gateway y servicios | no | script `:59-68`; `docs/DECISIONES.md:5-12` | No se exige `SERVICE_API_KEY` ni identidad del gateway en cada servicio | M | Medio (clientes que llamen directo) |
| Titularidad en `GET /api/v2/clientes` ✔✔ | no | `M/alojamientos-v2/clientes-v2.controller.ts:15-21,33-44`; `C/auth/decorators.ts:18` | Cualquier usuario registrado consulta por correo o identificación y obtiene identificación y teléfono ajenos; 200/404 permite enumerar | S | Medio (Booking usa API key; mantenerle el acceso) |
| `SERVICE_ROLE` con errata ✔✔ | parcial | `rol-servicio.ts:49-51`; `M/jobs/jobs.service.ts:45-46`; `M/jobs/bus-eventos.ts:43-44` | El ruteo cae a monolito (sirve todo), pero jobs y bus lo tratan como "no integration". Falta fallar al arrancar | S | Bajo |
| `/metrics` protegido | parcial | `C/metricas/metricas.ts:62-68`; `B/main.ts:22` | Abierto si no hay token; el 401 no es problem+json | S | Bajo |
| Límite de peticiones | parcial | `B/app.module.ts:30`; `B/main.ts:20` | En memoria por réplica; sin bloqueo por cuenta; sin proxy delante, `trust proxy 1` permite falsear `X-Forwarded-For` (✔✔ en código, efecto en Azure NO VERIFICADO) | M | Bajo |
| CORS y Helmet | sí | `B/main.ts:27-41`; `B/config/entorno.ts:17-42` | Sin brecha relevante | — | — |
| `admin_id` en la llegada | parcial | `M/host/host.controller.ts:180`; `M/host/host.service.ts:528` | Se acepta del cuerpo; permite atribuir la acción a otro | S | Bajo |

---

## B. Idempotencia

**Respuesta corta:** sí hay `Idempotency-Key` en crear, modificar y cancelar reservas (v1) y en crear y cancelar (v2). Se guarda en **BD** (tabla `idempotencia`, PK `(propietario, clave)`, `database/03_integracion.sql:118-128`). Ventana: purga diaria a las 03:00 de filas con más de 24 h, así que la retención real es de **24 a 48 h** (`M/jobs/jobs.service.ts:64-67,98-99`). Los pagos van dentro de la creación de la orden; no hay `POST` de pago propio del huésped.

| Elemento | Existe hoy | Dónde | Brecha | Esfuerzo | Riesgo contrato |
|---|---|---|---|---|---|
| Clave en reservas v1 y v2 | sí | `M/alojamientos/alojamientos.controller.ts:194-196,223-225,244-246`; `M/alojamientos-v2/alojamientos-v2.controller.ts:109-111,142-144,205-219,244-246` | — | — | — |
| Almacén persistente y atómico | sí | `C/idempotencia/idempotencia.interceptor.ts:68-73` | — | — | — |
| Respuesta guardada en la misma transacción ✔✔ | no | `idempotencia.interceptor.ts:52-60,76-83,121-123` | Si falla el `UPDATE` tras el COMMIT se borra la fila; si el proceso muere, a los 2 min se reclama. En ambos casos se re-ejecuta | M | Bajo |
| Protección de negocio contra duplicado, v1 ✔✔ | sí | `database/actualizar_reserva_duplicada.sql:14-24`; `database/03_integracion.sql:66` | El preview es de un solo uso. El chequeo `RESERVA_DUPLICADA` no bloquea entre previews distintos (razonamiento, sin probar) | S | Bajo |
| Protección de negocio contra duplicado, v2 ✔✔ | no | `M/alojamientos-v2/alojamientos-v2.service.ts:367-383`; `database/04_v2_integracion.sql:97` | La cotización no se marca usada: un reintento tras fallo crea otra reserva y otro pago. Solo frena el cupo | M | Medio |
| Unicidad en pagos ✔✔ | no | `database/01_esquema.sql:293-304,366` | `pago` no tiene `UNIQUE` | S | Bajo (revisar datos existentes) |
| Clave en `confirm-payment`, cancelación y llegada de admin | no | `M/host/host.controller.ts:123-202` | Dependen del estado, no de clave | M | Medio (Angular tendría que enviarla) |
| Clave en check-in/checkout v2, `early-checkin`, `promociones/contrato`, `clientes`, reseñas | no | `alojamientos-v2.controller.ts:77-81,149-167,195-200,252-266,293-297`; `clientes-v2.controller.ts:47-49` | Coincide con el contrato oficial, no con la frase de `CLAUDE.md` | M | Alto si se vuelve obligatoria |
| Hash del cuerpo | parcial | `idempotencia.interceptor.ts:46` | Depende del orden de claves y no incluye el método: falsos 422/409 | S | Bajo |
| Reclamación de huérfanos | parcial | `idempotencia.interceptor.ts:14,76-83` | No se invalida la petición original: posible ejecución paralela | M | Bajo |
| Errores 4xx guardados | parcial | `idempotencia.interceptor.ts:113-128` | `PRICE_CHANGED` o `ROOM_NO_LONGER_AVAILABLE` quedan fijados a la clave | S | Medio |
| Limpieza | sí | `jobs.service.ts:45-46,64-67` | Sin purga si `JOBS_ENABLED=false` en integration | S | Bajo |

Angular envía la cabecera solo en `orders/create`, `modify` y `cancel` (`F/core/services/reservas.service.ts:56,64,68`).

---

## C. Llamadas salientes

No hay llamadas HTTP directas entre los 4 servicios: se comunican por la BD compartida y RabbitMQ.

### C.1 Inventario y blast radius

| Llamada | Timeout | Retry | Circuit breaker | Bulkhead | Fallback | Qué arrastra si falla |
|---|---|---|---|---|---|---|
| Stock REST a Booking (`M/stock-grpc/stock-grpc.service.ts:220-233`) | 5 s | 3, 500 ms y 1 s, sin jitter | no | 10 por lote, sin límite global | solo log y contador | Booking queda con stock desfasado |
| Stock gRPC (`stock-grpc.service.ts:236-288`) | 3 s | igual | no | igual | REST es alternativa por configuración, no en caliente | Igual |
| Check-in a Booking (`M/integracion/notificador-checkin.ts:100-139`) | 8 s | job cada 30 s, 12 intentos, exponencial sin jitter | no | no | marca `checkin_notif_error` | La petición del admin espera hasta 8 s (`host.service.ts:535`); el job retiene una transacción |
| Check-out a Booking (`notificador-checkout.ts:63-68`) | 8 s | igual | no | no | sin ruta configurada no hace nada | Igual |
| `POST /host/orders/sync` (`M/host/host.service.ts:786-791`) | sin límite total | secuencial, hasta 20 × 8 s | no | no | no | Hasta 160 s frente a 60 s de Kong (`kong.tmpl.yml:10`): 504 con el trabajo aún corriendo |
| Publicación a RabbitMQ (`M/jobs/bus-eventos.ts:112-135`) | **ninguno** | cada 5 s, sin tope | no | no | rollback del lote | Retiene transacción y conexión del pool |
| PostgreSQL (`B/database/database.module.ts:40-45`) | conexión 8 s; **sin** `statement_timeout` ni `idle_in_transaction` | NO VERIFICADO | no | pool de 3 por réplica | no | Caen todas las rutas de los 4 servicios (BD compartida) |
| Kong a servicios (`kong.tmpl.yml:8-11`) | 30 s conexión, 60 s lectura | 2 | no (sin healthchecks) | límite de peticiones | no | Hasta ~90 s antes de fallar (cálculo, sin probar). Reintento de POST: NO VERIFICADO |
| Nominatim, navegador (`F/features/anfitrion/geocodificacion.service.ts:32-64`) | ninguno propio | no | no | cola 1 req/s | mensaje de error | Solo la pestaña; una petición colgada sin abortar bloquea la cola |
| Teselas OSM, navegador (`F/shared/mapa-ubicacion.ts:32`) | navegador | navegador | no | no | no | Solo el mapa |
| Webhooks salientes (`M/alojamientos/services/webhooks.service.ts:10`) | — | — | — | — | — | No hay entrega; solo se insertan filas (`database/03_integracion.sql:216-231`) |

### C.2 Brechas

| Elemento | Existe hoy | Dónde | Brecha | Esfuerzo | Riesgo contrato |
|---|---|---|---|---|---|
| Timeout en llamadas a Booking | sí | `stock-grpc.service.ts:64,226`; `notificador-checkin.ts:6,104` | — | — | — |
| Timeout de publicación y de consultas | no | `bus-eventos.ts:119-134`; `database.module.ts:40-45` | Una llamada colgada retiene conexiones sin límite | S | Bajo |
| Sin red dentro de transacciones | no | `jobs.service.ts:85-91,103,115` | Con pool 3, outbox y check-in pueden dejar 1 conexión para HTTP (agotamiento NO VERIFICADO) | M | Bajo |
| Retry con backoff y jitter | parcial | `stock-grpc.service.ts:65,192-213`; `notificador-checkin.ts:134` | Sin jitter; stock trata 401/403/408/429 como `INVALID_SLOT` y no reintenta (`stock-grpc.service.ts:205-231`) | S | Bajo |
| Circuit breaker | no | — | Booking caído se sigue golpeando | M | Bajo |
| Bulkhead | parcial | `stock-grpc.service.ts:66,116,185` | Sin límite global de envíos simultáneos | M | Bajo |
| Fallback y reconciliación de stock | parcial | `stock-grpc.service.ts:168`; `B/scripts/cargar-stock.ts:21` | `cargarTodo` solo es manual | S | Bajo |
| `ReservaModificada` actualiza stock | no | `M/jobs/topologia-eventos.ts:40-55`; `database/03_integracion.sql:157-178` | El cambio de fechas no se envía a Booking | S | Bajo |
| Check-in sin duplicados | parcial | `notificador-checkin.ts:53-58,100-105` | Respuesta tardía implica reenvío; deduplicación de Booking NO VERIFICADO | S | Medio |
| `sync` acotado | no | `host.service.ts:786-791` | Debe ser asíncrono o por lotes | M | Medio (Angular lee `{checkin, checkout}`) |
| Health que refleje dependencias | parcial | `M/health/health.controller.ts:16-23`; `backend/Dockerfile:22` | `/health` responde 200 aun degradado; ignora RabbitMQ | S | Medio |
| Arranque tolerante | no | `B/main.ts:56`; `B/database/db.service.ts:74-82`; `bus-eventos.ts:79-84` | Sin BD o sin RabbitMQ el proceso cae y depende del reinicio | S | Bajo |

---

## D. RabbitMQ

Topología (`bus-eventos.ts:155-176`, `topologia-eventos.ts:18-55`): exchange `posada.eventos` (topic) y `posada.eventos.dlx` (direct); por consumidor (`auditoria`, `notificaciones`, `stock`) una cola, una `.retry` y una `.dlq`. Mensajes persistentes, publisher confirms, prefetch 10.

| Elemento | Existe hoy | Dónde | Brecha | Esfuerzo | Riesgo contrato |
|---|---|---|---|---|---|
| DLQ | sí | `bus-eventos.ts:159-174` | Sin TTL, límite ni consumidor | — | — |
| Retry con TTL | sí | `bus-eventos.ts:164-171`; `topologia-eventos.ts:27` | Espera fija de 10 s; si falla publicar al retry, `nack(requeue)` sin espera (`bus-eventos.ts:229-230`) | S | Bajo |
| `MAX_INTENTOS` | sí (3) | `topologia-eventos.ts:24`; `bus-eventos.ts:209,223` | No configurable por entorno | S | Bajo |
| Retry y DLQ para stock ✔✔ | no | `stock-grpc.service.ts:112-119,190-216`; `bus-eventos.ts:199-213` | Se hace `ack` antes de enviar: tras 3 fallos el evento se pierde | S | Bajo |
| Tope de intentos del outbox ✔✔ | no | `database/01_esquema.sql:344-353`; `jobs.service.ts:86-116` | Un fallo permanente de publicación revierte el lote y bloquea lo posterior. Los errores de consumidor no causan esto | M | Bajo |
| Alerta o métrica de DLQ | no | `bus-eventos.ts:212`; `metricas.ts` | Solo un log. Alertas del broker: NO VERIFICADO | M | Bajo |
| Endpoint de reproceso de DLQ | no | `docs/RABBITMQ.md:52-58` | Reproceso manual desde el panel | M | Bajo (ruta nueva) |
| Reejecución del outbox | sí | `M/admin/admin.controller.ts:127-131` | `POST /api/v1/admin/jobs/publicar-outbox/ejecutar`, **con RBAC** (ADMIN). No mueve la DLQ | — | — |
| `correlationId` de extremo a extremo ✔✔ | no | `database/01_esquema.sql:569`; `bus-eventos.ts:127` | Lleva el id de la reserva, no el de la petición (`docs/RABBITMQ.md:38` dice lo contrario) | M | Medio (`correlationid` del feed `/eventos`) |
| Idempotencia del consumidor | parcial | `database/10_evento_procesado.sql:14-19`; `M/jobs/consumidores-eventos.ts:49-56` | Verificar-actuar-marcar no atómico (límite ya anotado en `docs/DECISIONES.md:23`) | M | Bajo |
| Orden de eventos | no | `jobs.service.ts:115`; `bus-eventos.ts:182-189` | Publicación y consumo en paralelo | M | Bajo |
| Una sola réplica publicando | sí | `jobs.service.ts:14-20,87-111` | — | — | — |
| Cola de stock sin consumidor | parcial | `stock-grpc.service.ts:102-108`; `bus-eventos.ts:157-176` | Con stock desactivado, la cola crece sin límite | S | Bajo |

---

## E. Interoperabilidad

| Elemento | Existe hoy | Dónde | Brecha | Esfuerzo | Riesgo contrato |
|---|---|---|---|---|---|
| Moneda explícita en API | parcial | Sí: `M/alojamientos/dto/respuestas.dto.ts:52,64,144,238,269,281`; `alojamientos-v2.service.ts:215,278,653,914,1507`. No: `alojamientos-v2.service.ts:497-498,875,1018,1062-1063,1376-1377`; `database/01_esquema.sql:627-661` | Importes sin moneda propia (reembolso, penalidad, consumos, precio por noche) | S | Bajo si se añaden campos |
| Moneda en eventos | no | `database/01_esquema.sql:583`; `alojamientos-v2.service.ts:1214-1221`; `backend/contracts/events/posada-events-asyncapi.yaml:210-219` | `monto` y `total` sin `currency` | S | Bajo si es aditivo |
| Formato de dinero uniforme | no | `M/alojamientos-v2/util-v2.ts:16-19`; `respuestas.dto.ts:18-26` | v1 usa número, v2 cadena decimal | L | **Alto** |
| JSON-LD | no | — | No existe | L | Alto si reemplaza el JSON actual |
| HAL | parcial | `respuestas.dto.ts:272-273`; `alojamientos-v2.service.ts:230,282,502,671,807,877,989,1517` | Hay `_links`, sin `application/hal+json`. Angular depende de `_links.cancel` y `modify` (`F/features/mis-reservas/mis-reservas.component.ts:77-90`) | M | Medio |
| Negociación por `Accept` | no | `B/main.ts:44` | Sin 406; versionado solo por URL | M | Medio |
| Booking como adaptador puro | no | `stock-grpc.service.ts:56-63,90-94,136`; `M/host/host.service.ts:92,456,474,531`; `alojamientos-v2.service.ts:492,987,1212-1217` | Sin puerto: condicionales por canal y vocabulario de Booking en el dominio | L | Medio |
| Validación de entrada | sí | `C/validation/validation.ts:19-22`; `B/main.ts:45` | Algunos cuerpos sin DTO (`host.controller.ts:174`) | S | Medio |
| Validación de salida | no | — | Las respuestas no se validan contra el esquema | M | Bajo |
| OpenAPI | sí | `backend/contracts/` | `docs/openapi.json` al día: NO VERIFICADO | S | Bajo |
| Esquemas de eventos | parcial | `backend/contracts/events/posada-events-asyncapi.yaml` | Sin validación en publicador ni consumidor; sin JSON Schema | M | Bajo |
| Tests de contrato | parcial | `backend/scripts/contract-check.js:3-28`; `B/contract/booking-consumidor.pact.spec.ts:24-120` | Solo rutas y métodos de v1; 5 interacciones Pact sin importes ni eventos | M | Bajo |
| Contrato v2 igual al código | parcial | `alojamientos-v2.service.ts:37`; `backend/contracts/alojamientos-openapi-v2.yaml:112` | Tasa municipal 0 en código frente a USD 2,00 en el contrato | S | **Alto** (cambia totales) |

---

## F. Observabilidad

### F.1 Recorrido del identificador

Kong lo genera (`gateway/kong.tmpl.yml:165-166`) → el backend lo acepta o crea (`C/middleware/http-middlewares.ts:12-19`) → log de acceso y auditoría → **se corta en la BD** (`database/01_esquema.sql:569`) → outbox, AMQP y worker usan el id de la reserva → Booking recibe uno sintético (`notificador-checkin.ts:102`) o ninguno (`stock-grpc.service.ts:222-239`).

| Elemento | Existe hoy | Dónde | Brecha | Esfuerzo | Riesgo contrato |
|---|---|---|---|---|---|
| `X-Correlation-Id` HTTP | sí | `http-middlewares.ts:12-28`; `kong.tmpl.yml:165-166` | Angular no lo envía; v1 no lo pone en el cuerpo del error | S | Bajo |
| Correlación hasta el worker ✔✔ | no | `database/01_esquema.sql:569`; `consumidores-eventos.ts:76,105` | Ver D | M | Medio |
| Correlación hacia Booking | no | `stock-grpc.service.ts:222-239` | Sin cabecera ni metadata | S | Bajo |
| `traceparent` / OpenTelemetry | no | `docs/ARQUITECTURA_MICROSERVICIOS.md:116,142` | No hay trazas distribuidas | L | Bajo |
| Logs estructurados | sí | `C/logging/log-json.ts:1-6` | Logs de error de stock y del bus sin correlación | S | Bajo |
| Logs sin datos sensibles | parcial | `M/alojamientos-v2/clientes-v2.ts:56` | Registra la identificación en claro (el contrato v2 `:187` pide no registrar `x-pii`) | S | Bajo |
| Cuerpo de Booking en logs | parcial | `notificador-checkin.ts:107,121` | Hasta 200 caracteres; contenido NO VERIFICADO | S | Bajo |
| IP en auditoría | sí | `C/logging/auditoria.ts:21` | Decidir base legal y retención | S | Bajo |
| Observabilidad del frontend | sí | `F/core/services/observabilidad.service.ts:12-17,92-155` | Enmascara datos; el texto de botones podría incluir nombres | S | Bajo |
| Métricas | parcial | `C/metricas/metricas.ts:8-69`; `kong.tmpl.yml:171` | Solo HTTP y memoria: nada de outbox, colas, stock o pool | M | Bajo |
| Readiness | parcial | `health.controller.ts:16-23`; `alojamientos-v2.service.ts:92-119` | Solo comprueba la BD | S | Medio |
| Health v2 sin datos de negocio | no | `alojamientos-v2.service.ts:101-111` | Público y sin límite; expone propiedades y ocupación | S | Medio (campos del contrato v2) |
| Alertas y tableros | NO VERIFICADO | — | No se hallaron en el código revisado; búsqueda no exhaustiva | M | Bajo |

---

## G. Pruebas y CI

- **Backend**: 23 suites Jest en `backend/src`, 144 casos (conteo por texto `it(`/`test(`). Se concentran en host (3 suites; 38 casos en `host.service.habitaciones`), bus y consumidores, auth, admin e integración.
- **Frontend**: 22 specs Karma/Jasmine, 118 casos; fuertes en `shared/` y diálogos de admin.
- **Cobertura aproximada**: porcentaje NO VERIFICADO (no hay configuración ni umbrales y no se ejecutó). Por archivos: **ninguno de los 8 controladores** tiene spec; tampoco `jobs.service`, `stock-grpc.service`, `cuenta.service`, `catalogo.service`, los filtros de error, los middlewares ni, en Angular, los servicios de API, los guards y el flujo de reserva y pago.
- **Pact**: consumidor `Booking-Prototipo`, proveedor `Posada-EC`, 5 interacciones (health, categorías, orden sin clave 400, clientes 400 y 404).
- **CI** (`.github/workflows/ci.yml`, en cada push y PR): backend `npm ci`, `lint`, `test`, `build`, `contract:check`, `gateway:check`, `test:roles`; frontend `npm ci`, `lint`, `ng test`, `build`.

| Elemento | Existe hoy | Dónde | Brecha | Esfuerzo | Riesgo contrato |
|---|---|---|---|---|---|
| Unitarias backend y frontend en CI | sí | `ci.yml:13-48` | — | — | — |
| Specs de controladores / HTTP | no | `M/*/…controller.ts` | Ver el defecto de la fila siguiente | M | Bajo |
| Cambio de habitación en check-in ✔✔ | **defecto** | `host.controller.ts:174-184`; `host.service.ts:494-496`; `F/core/services/anfitrion.service.ts:243` | El controlador no reenvía `motivo_cambio`: por HTTP, todo cambio de habitación da 400. El spec llama al servicio directo | S | Bajo |
| Verificación Pact del proveedor | no (en CI) | `backend/scripts/verificar-pact.cjs:8-19` | Manual y sin `stateHandlers` | M | Bajo |
| `contract:check` contra el código | parcial | `ci.yml:29` | CI no ejecuta `docs:openapi`; compara un JSON versionado | S | Bajo |
| Contrato Angular protegido por pruebas | no | `F/core/services/` | Un cambio de ruta o campo no rompe CI | M | Bajo |
| E2E | parcial | `backend/scripts/prueba-v2.cjs` | No corre en CI | M | Bajo |
| Cobertura y umbrales | no | `backend/package.json:73-85` | — | S | Bajo |
| Imagen Docker, despliegue, escaneo de seguridad | no | `.github/` | Solo `dependabot.yml` | M | Bajo |

---

## H. Frontends: contrato que NO se puede romper

No hay código Flutter en este repositorio. Qué endpoints usa la app Flutter está **NO VERIFICADO**; la lista siguiente es solo la de Angular (marketplace y admin).

| Elemento | Existe hoy | Dónde | Brecha | Esfuerzo | Riesgo contrato |
|---|---|---|---|---|---|
| Acceso al API concentrado en servicios | sí | `F/core/services/`; `F/features/anfitrion/politicas.service.ts:22` | — | — | — |
| Modelos tipados | parcial | `F/core/services/admin.service.ts:7,69-85` | Admin usa `Fila` genérico y cuerpos `object` | S | Bajo |
| Inventario de lo que usa Flutter | no | — | Sin él, "no romper" no se puede comprobar | S | **Alto** |
| Pruebas de contrato del consumidor Angular/Flutter | no | — | Ver G | M | Bajo |
| Documentación de excepciones | parcial | `alojamientos.controller.ts:197` | `orders/create` responde sin envoltorio `{status,message,data}` | S | **Alto** si se "uniforma" |

### H.1 Reglas transversales

- Base `/api/v1`; producción en `frontend/src/environments/environment.ts:4`. Angular no consume `/api/v2`.
- Cabeceras: `X-Device-Fingerprint` siempre, `Authorization: Bearer` si hay sesión (`F/core/interceptors/api.interceptor.ts:19-27`), `Idempotency-Key` (UUID) en crear, modificar y cancelar. CORS debe seguir permitiéndolas y exponiendo `X-Correlation-Id` (`B/main.ts:39-40`).
- Error: `type, title, status, detail?, code, invalidParams?[{name, reason}]`; `leerError()` usa `detail`, `title`, `code`, `invalidParams` y la cabecera `X-Correlation-Id` (`F/core/services/api-base.ts:26-38`).
- Estados con comportamiento: 0/408/502/503/504 reintentan solo GET; 401 cierra sesión; 403 va a acceso denegado; 409 en registro marca el correo; 402 `PAYMENT_NOT_AUTHORIZED`, `PRICE_CHANGED` y `ROOM_NO_LONGER_AVAILABLE` tienen rama propia en la reserva.
- También depende de los nombres `customer_details*` en `invalidParams`.

### H.2 Endpoints (61)

Marketplace, cuenta y autenticación:

| # | Método y ruta | Envía | Lee |
|---|---|---|---|
| 1 | POST `/search` | booker, currency, checkin, checkout, guests, city?, province?, accommodation_type?, max_price?, min_stars?, sort_by?, rows, page? | SearchResponse |
| 2 | POST `/details` (catálogo y políticas) | accommodations[], extras[], rows | DetailsResponse |
| 3 | POST `/availability` | accommodation, booker, checkin, checkout, guests, currency | AvailabilityResponse |
| 4 | POST `/reviews` | accommodations[], rows, page? | ReviewsResponse |
| 5 | POST `/reviews/scores` | accommodations[] | data: Puntaje[] |
| 6 | POST `/constants` | {} | data: Constantes |
| 7 | POST `/orders/preview` | accommodation_id, product_id, guests | PreviewResponse |
| 8 | POST `/orders/create` (201, clave) | order_preview_id, payment_reference o payment_method, customer_details{first_name, last_name, email, document_type, document_number, business_name} | OrderDetail sin envoltorio |
| 9 | GET `/orders/{id}` | — | OrderDetail |
| 10 | POST `/orders/{id}/modify` (clave) | checkin?, checkout?, guests? | OrderDetail |
| 11 | POST `/orders/{id}/cancel` (clave) | null | CancelacionResultado |
| 12 | GET `/me/orders` | limit, offset | data: Listado de MiOrden |
| 13 | GET `/orders/{id}/cancel-preview` | — | Liquidacion |
| 14 | GET `/orders/{id}/invoice` | — | Factura |
| 15 | GET `/orders/{id}/timeline` | — | EventoTraza[] |
| 16 | POST `/orders/{id}/review` | nota_global, comentario? | {id} |
| 17 | POST `/auth/login` | email, password | data: Sesion |
| 18 | POST `/auth/register` (201) | RegistroDatos | data: Sesion |
| 19 | POST `/auth/forgot-password` | email | data: {enlace_simulado?} |
| 20 | POST `/auth/reset-password` | token, password | data: null |
| 21 | GET `/me` | — | data: Perfil |
| 22 | PATCH `/me` | CambiosPerfil | Perfil |

Admin (rol ADMIN):

| # | Método y ruta | Envía | Lee |
|---|---|---|---|
| 23 | GET `/admin/indicators` | — | Indicadores |
| 24 | GET `/admin/sales-by-city` | — | provincia, ciudad, reservas, noches, volumen |
| 25 | GET `/admin/top-accommodations` | — | codigo, nombre, reservas, volumen (sin llamadas en componentes) |
| 26 | GET `/admin/accommodations` | estado, q, limit, offset | codigo, nombre, tipo, ciudad, unidades_activas, estado |
| 27 | PATCH `/admin/accommodations/{codigo}/status` | estado | codigo, estado |
| 28 | GET `/admin/users` | q, limit, offset | id, nombres, apellidos, email, rol, activo |
| 29 | POST `/admin/users` | email, nombres, apellidos, password | usuario creado |
| 30 | PATCH `/admin/users/{id}/status` | activo | id, activo |
| 31 | PATCH `/admin/users/{id}/role` | rol: 'ADMIN' | id, rol |
| 32 | GET `/admin/catalogs` | — | Catalogos |
| 33 | POST `/admin/catalogs/amenities` | nombre, categoria | — |
| 34 | POST `/admin/catalogs/cities` | provincia, nombre | — |
| 35 | GET `/admin/taxes` | — | id, nombre, tipo, porcentaje, vigente_desde, vigente_hasta |
| 36 | POST `/admin/taxes` | nombre, tipo, porcentaje, vigente_desde, vigente_hasta? | — |
| 37 | PATCH `/admin/taxes/{id}` | vigente_hasta | id, vigente_hasta |
| 38 | GET `/admin/events` | tipo, limit, offset | id, tipo, correlacion_id, created_at, publicado_en, payload |
| 39 | POST `/admin/jobs/{nombre}/ejecutar` | null (completar-estancias, publicar-outbox, purgar-idempotencia) | job, ejecutado, afectados |

Operación del catálogo y reservas (rol ADMIN, prefijo `/host`):

| # | Método y ruta | Envía | Lee |
|---|---|---|---|
| 40 | GET `/host/accommodations` | — | ResumenAlojamiento[] |
| 41 | GET `/host/accommodations/{codigo}` | — | AlojamientoEditable |
| 42 | POST `/host/accommodations` | DatosAlojamiento | codigo |
| 43 | PATCH `/host/accommodations/{codigo}` | DatosAlojamiento parcial | AlojamientoEditable |
| 44 | POST `/host/accommodations/{codigo}/publish` | null | estado |
| 45 | POST `/host/accommodations/{codigo}/unpublish` | null | estado |
| 46 | POST `/host/accommodations/{codigo}/units` | Unidad sin id ni activa | Unidad |
| 47 | PATCH `/host/units/{id}` | Unidad parcial | Unidad |
| 48 | GET `/host/units/{id}/calendar` | desde, hasta | DiaCalendario[] |
| 49 | PUT `/host/units/{id}/calendar` | dias[]{fecha, precio_noche, cantidad_a_la_venta} | dias |
| 50 | GET `/host/orders` | limit, offset, estado, estado_pago | Listado de ReservaHost |
| 51 | POST `/host/orders/{id}/arrival` | observaciones?, huespedes_reales?, habitacion_id?, motivo_cambio? | RespuestaLlegada |
| 52 | GET `/host/orders/{id}/available-rooms` | — | DatosCheckinHost |
| 53 | POST `/host/orders/{id}/departure` | DatosSalida | RespuestaSalida |
| 54 | GET `/host/accommodations/{codigo}/rooms` | — | HabitacionHost[] |
| 55 | PATCH `/host/accommodations/{codigo}/rooms/{id}` | estado | id, estado |
| 56 | POST `/host/orders/{id}/confirm-payment` | null | reserva, ya_confirmado |
| 57 | POST `/host/orders/{id}/cancel` | motivo? | reserva, penalidad, reembolso |
| 58 | GET `/host/income` | — | FilaIngresos[] |
| 59 | POST `/host/orders/sync` | null | checkin, checkout |
| 60 | GET `/host/reviews` | — | ResenaHost[] |
| 61 | POST `/host/reviews/{id}/reply` | respuesta | id |

Externas, desde el navegador: Nominatim `search` y `reverse`.

### H.3 Campos por tipo

`?` = opcional. Archivo base: `F/core/models/api.models.ts` salvo indicación.

- **Envoltorios**: RespuestaApi{status, message, data} · Listado{items, total, limit, offset} · ProblemDetails{type, title, status, detail?, code, invalidParams?[{name, reason}]}
- **Sesión**: Usuario{id, email, nombres, apellidos, rol, es_anfitrion} · Sesion{access_token, token_type, expires_in, scope, user} · RegistroDatos{email, password, nombres, apellidos, telefono?, tipo_documento?, numero_documento?}
- **Búsqueda**: Huespedes{number_of_adults, number_of_rooms, children?} · SearchResponse{request_id, data[{id, url}], next_page}
- **Disponibilidad**: AvailabilityResponse{request_id, data{id, currency, products, url}} · Producto{id, name, max_occupancy, available_rooms, nights, price, cancellation_policy} · Precio{base, service_fee, taxes, cleaning_fee, total} · PoliticaCancelacion{name, description, rules[{hours_before, penalty_percent}]}
- **Detalle**: DetailsResponse{request_id, data, next_page} · DetalleAlojamiento{id, name, type, url, country, city{id, name, province}, location{address, latitude, longitude}, stars, rating{score, reviews}, price_from, currency, cover_photo, description?, facilities?[{id, name, category}], payment?{methods}, photos?[{url, order, cover}], policies?{cancellation, checkin_from, checkout_until, min_nights, max_nights, booking_mode, house_rules}, rooms?[{name, max_occupancy, bedrooms, beds, bathrooms, quantity, base_price_per_night}]}
- **Reseñas y constantes**: ReviewsResponse{request_id, data, next_page} · Resena{id, accommodation_id, score, comment, author, created_at, host_reply} · Puntaje{id, score, number_of_reviews, distribution} · Constantes{accommodation_types[{id, name}], facilities[{id, name, category}], cancellation_policies[{id, name, description}], provinces[{name}], cities[{id, name, province}], booking_statuses[{name}]}
- **Órdenes**: PreviewResponse{request_id, data{order_preview_id, total_price, currency}} · OrderDetail{order_id, locator, status, accommodation_details{id, name, checkin, checkout, guests, units[{name, quantity}], url}, total_price, currency, creation_date, _links} · MiOrden = OrderDetail + {estado_interno, portada, tiene_resena, metodo_pago, estado_pago} · CancelacionResultado{order_id, status, penalty, refund, currency} · Liquidacion{order_id, simulada, horas_anticipacion, porcentaje_aplicado, penalty, refund, currency}
- **Factura y trazas**: Factura{id, numero, estado, emitida_en, anulada_en, reserva_codigo, emisor_nombre, emisor_identificacion, comprador_nombre, comprador_tipo_documento?, comprador_identificacion, comprador_email, subtotal_sin_impuestos, servicio, iva, total} · EventoTraza{evento_id, tipo, agregado, created_at, publicado_en, payload}
- **Perfil** (`perfil.service.ts:7-24`): Perfil{id, email, nombres, apellidos, telefono, tipo_documento, numero_documento, razon_social, rol, es_anfitrion, created_at} · CambiosPerfil{nombres?, apellidos?, telefono?, razon_social?, tipo_documento?, numero_documento?}
- **Admin** (`admin.service.ts:9-24`): Indicadores{usuarios_activos, alojamientos_publicados, alojamientos_suspendidos, reservas_confirmadas, solicitudes_pendientes, reservas_canceladas, volumen_reservado} · Catalogos{tipos[{id, nombre}], amenidades[{id, nombre, categoria}], politicas[{id, nombre, descripcion}], ciudades[{id, provincia, nombre}]}
- **Alojamientos** (`anfitrion.service.ts:7-60`): ResumenAlojamiento{codigo, nombre, tipo, ciudad, provincia, estado, modo_reserva, precio_desde, portada, calificacion, num_resenas, unidades_activas} · Unidad{id, nombre, capacidad_huespedes, num_habitaciones, num_camas, num_banos, cantidad, precio_noche_base, activa} · DatosAlojamiento{tipo_id, ciudad_id, politica_id, nombre, descripcion, direccion, latitud, longitud, telefono_contacto?, hora_checkin?, hora_checkout?, noches_min?, noches_max?, tarifa_limpieza?, modo_reserva?, reglas_casa?, categoria_estrellas?, amenidades?, imagenes?[{url, es_portada?}]} · AlojamientoEditable = DatosAlojamiento + {codigo, estado, unidades}
- **Operación** (`anfitrion.service.ts:62-197`): DiaCalendario{fecha, precio_noche, cantidad_a_la_venta, precio_efectivo, cupo_libre} · ReservaHost{id, codigo, estado, alojamiento, alojamiento_codigo, huesped, fecha_entrada, fecha_salida, num_huespedes, total, created_at, metodo_pago, estado_pago, canal_booking, checkin_en, checkout_en, habitacion_asignada, hora_checkout, motivo_cancelacion, cancelada_por, cancelada_en, titular_nombre, titular_tipo_documento, titular_identificacion} · RespuestaLlegada{reserva, estado, habitacion_asignada, huespedes_extra, aforo_maximo, ya_registrado, booking_notificado} · DatosSalida{observaciones?, consumos?[{item, cantidad, precio}], metodo_pago_consumos?} · RespuestaSalida{reserva, estado, habitacion_en_preparacion, consumos_total, ya_registrado, booking_notificado} · HabitacionHost{id, numero, estado, actualizada_en, alojamiento_codigo, alojamiento, unidad, reserva_codigo, proxima_codigo?, proxima_entrada?, proxima_salida?, proxima_huesped?} · DatosCheckinHost{es_hotel, numerada, habitaciones_libres[{id, numero}], habitacion_asignada, alojamiento_codigo, sugerencias[{codigo_tipo, nombre, capacidad, precio_noche, libres}]} · FilaIngresos{mes, estancias, ingreso_sin_iva, impuestos, ingreso_bruto} · ResenaHost{id, alojamiento, nota_global, comentario, respuesta_anfitrion, autor, created_at}

Límite: los nombres salen de las interfaces y, para admin, de las plantillas. El uso campo por campo en las plantillas del marketplace está NO VERIFICADO; hasta comprobarlo, tratar todos como obligatorios.

---

## Top 10 brechas por impacto en la rúbrica

Solo se conoce que el Criterio 2 (identificación y optimización de problemas) pesa 60 %; no se encontró la rúbrica en el repositorio. El orden prioriza problemas **demostrables** (reproducir antes y medir después), su gravedad y su coste. Es un juicio, no un puntaje oficial.

### Hallazgo 1 · Severidad ALTA: el token de recuperación de clave viaja en la respuesta de la API

**Estado: RESUELTO.**

- Corregido en el código en el commit `28dcdf7`: el enlace solo se devuelve con `APP_ENV=development` y `NODE_ENV` distinto de `production`, con 9 casos de prueba en `auth-recuperacion.spec.ts`.
- Verificado en Azure por el equipo: `APP_ENV=production` y `NODE_ENV=production`, con lo que el enlace no se devuelve. Esta auditoría no accedió a Azure y no comprobó qué commit está desplegado.

Lo que sigue describe el problema **antes** de la corrección (los números de línea son los de entonces).

**Condición original:** el backend no tenía `APP_ENV` exactamente igual a `production`. Hallazgo por lectura de código.

**1. Cómo se filtra**

- `POST /api/v1/auth/forgot-password` genera el token (`backend/src/modules/auth/auth.service.ts:98`) y lo devuelve en `data.enlace_simulado` (`auth.service.ts:104-105`; `auth.controller.ts:50-52`), como `{PUBLIC_WEB_URL}/restablecer-clave?token=…` (token en la query).
- No sale por logs (`backend/src/common/middleware/http-middlewares.ts:25` registra solo la ruta), ni por outbox o RabbitMQ (`token_usuario` no emite eventos), ni por correo (no hay ningún mailer). En la BD solo se guarda su SHA-256 (`auth.service.ts:102`; `database/01_esquema.sql:88-98`).

**2. Quién puede verlo**

- **Cualquiera, sin autenticarse**, que conozca el correo de una cuenta activa. No hace falta ser admin ni tener acceso a logs. Único freno: 5 peticiones por minuto por IP y réplica (`auth.controller.ts:13,48`).
- Sirve contra cuentas ADMIN: la consulta no filtra por rol (`auth.service.ts:91`) y el correo del admin figura en el repositorio (`database/02_datos_demo.sql:4,17`; se retiró de la documentación en `8368959`).
- Con el token se llama a `POST /api/v1/auth/reset-password` (`auth.service.ts:109-124`). No hace falta la pantalla web.
- La respuesta además revela si el correo existe: trae `enlace_simulado` o `{}` (`auth.service.ts:92-96,105`).

**3. ¿Explotable en Azure?** **No**, según la verificación de variables del equipo. El análisis previo del repositorio era:

- `scripts/desplegar-microservicios-azure.sh:32,62` fija `NODE_ENV=production` y copia el resto de variables de la app original; no fija `APP_ENV`. `backend/Dockerfile:12` tampoco.
- `entorno.ts:5,17` acepta `APP_ENV` o `NODE_ENV`, pero `auth.service.ts:104` solo mira `APP_ENV`: con `NODE_ENV=production` y sin `APP_ENV`, el enlace se devuelve.
- La ruta se publica por el gateway (`gateway/kong.tmpl.yml:88-118`), así que no depende de si el ingress de los servicios es `internal` o `external`.
- `render.yaml:15-16` sí fija `APP_ENV=production` (valor real en Render: NO VERIFICADO). En local es explotable con `backend/.env.example:13-14` (`development`) o sin `APP_ENV`.
- Cómo cerrarlo: mirar en el portal el valor de `APP_ENV` en el servicio `identity`.

**4. Cambio mínimo (aplicado en `28dcdf7`)**

- En `auth.service.ts:104`, invertir la condición para que falle cerrado: devolver el enlace solo si `APP_ENV` es `development` **y** `NODE_ENV` no es `production`; en cualquier otro caso, `{}`. Añadir una prueba por combinación.
- Mitigación sin código: definir `APP_ENV=production` en `identity`.
- **Contrato:** no cambia ruta, estado 200 ni envoltorio; `enlace_simulado` ya es opcional. Angular lo trata como tal (`frontend/src/app/features/auth/recuperar.component.ts:62`) y además esa pantalla no está enrutada (`frontend/src/app/app.routes.ts:43-44` redirige a `login`). Flutter: **NO VERIFICADO** (su código no está aquí); solo le afectaría si leyera `enlace_simulado`.
- Efecto funcional: sin mailer, donde no se devuelva el enlace nadie puede recuperar su clave.

**Fuera del cambio mínimo, relacionado**

- Pedir un token nuevo no invalida los anteriores (`auth.service.ts:99-103`).
- Cambiar la clave no cierra las sesiones JWT abiertas (`auth.service.ts:120`; `backend/src/common/auth/guards.ts:27-39`).
- La clave de las cuentas demo sigue en el repositorio (`database/02_datos_demo.sql:3`) y en el historial de Git; se retiró de la documentación en `8368959`. Si producción la cambió (`database/produccion_asegurar_cuentas_demo.sql`): **NO VERIFICADO**.

| # | Brecha | Cómo demostrarla | Esfuerzo | Riesgo contrato |
|---|---|---|---|---|
| 1 | **resuelto** (`28dcdf7`) · Token de recuperación en la respuesta si `APP_ENV` ≠ `production` | `auth-recuperacion.spec.ts`; variables verificadas en Azure por el equipo | S | Bajo |
| 2 | Reserva y pago duplicados en v2 tras fallo posterior al COMMIT (B) | Inyectar fallo en el `UPDATE` de idempotencia y reintentar | M | Medio |
| 3 | Eventos de stock perdidos por `ack` anticipado; modificaciones no enviadas (C, D) | Apagar el stock falso, reservar y mirar colas y DLQ | S | Bajo |
| 4 | Red dentro de transacciones, pool de 3, sin timeouts ni circuit breaker; `sync` de hasta 160 s (C) | Booking lento y carga concurrente; medir p95 y errores de conexión | M | Bajo a Medio |
| 5 | Outbox sin tope, DLQ sin alerta, métrica ni reproceso (D) | Forzar un fallo de publicación y un mensaje a DLQ | M | Bajo |
| 6 | Datos personales ajenos en `/api/v2/clientes` e identificación en logs (A, F) | Consultar con un usuario común | S | Medio |
| 7 | Servicios en ingress external sin control entre gateway y servicio; script distinto de D-01 (A) | Comparar la respuesta directa y por gateway (con autorización) | M | Medio |
| 8 | Correlación cortada en la BD y sin `traceparent` (F) | Seguir un `X-Correlation-Id` hasta el worker | M | Medio |
| 9 | Pruebas que no ven el HTTP: defecto `motivo_cambio`, Pact fuera de CI, contrato Angular sin protección (G, H) | Prueba HTTP del cambio de habitación | S a M | Bajo |
| 10 | Interoperabilidad: importes sin moneda, sin adaptador de Booking, tasa municipal distinta del contrato (E) | Comparar respuestas y eventos con el contrato | M a L | Medio a Alto |

---

## Preguntas para el docente

Registradas en [`PREGUNTAS_DOCENTE.md`](PREGUNTAS_DOCENTE.md).

1. ¿Cuál es la rúbrica completa del Reto 3 (criterios, pesos y evidencias)? Solo conocemos que el Criterio 2 pesa 60 %.
2. En el Criterio 2, ¿se exige medir antes y después (latencia, errores, duplicados) o basta identificar y corregir?
3. ¿Se exigen JSON-LD, HAL o negociación por `Accept`, o basta con `_links` y JSON versionado por URL?
4. ¿Se puede cambiar el formato de dinero de v1 (número) o solo añadir campos como `currency`?
5. El contrato v2 indica tasa municipal de USD 2,00 y el código usa 0. ¿Cuál manda?
6. ¿Circuit breaker y bulkhead deben usar una librería, puede ser código propio o vale configurarlos en Kong?
7. ¿Se acepta ingress external con `SERVICE_API_KEY` en cada servicio, o hay que volver a ingress internal?
8. ¿Basta el `correlationId` de extremo a extremo o se exige `traceparent` / OpenTelemetry?
9. Para la DLQ, ¿se espera endpoint de reproceso con RBAC y alerta real, o basta el procedimiento documentado?
10. ¿Hay un mínimo de cobertura o de pruebas de contrato en CI?
11. ¿Qué endpoints consume la app Flutter y dónde está su código? ¿Forma parte de la evaluación?
